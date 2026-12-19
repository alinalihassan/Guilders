import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";

import { type InsertTransaction, transaction } from "../db/schema/transactions";
import type { ProviderTransaction } from "../providers/types";
import { applyRulesToTransactions } from "./apply-rules";
import type { Database } from "./db";
import { enrichSyncedAccountTransactions, toInsertTransaction } from "./enrich-transaction";
import { queueCategories } from "./enrichment/ask-model";
import { enrichUserTransactions } from "./enrichment/run";
import { isFieldLocked, SYNCED_TRANSACTION_LOCKED_ATTRIBUTES } from "./locked-attributes";

const INSERT_CHUNK = 500;
/** Keeps these locks apart from any other use of them. */
const SYNC_LOCK = 7401;

/**
 * Adds the rows an account doesn't have yet and gives back their ids. Syncs of one account take
 * turns here, so two at once, such as the hourly one and a refresh, can't add the same payment.
 */
export async function insertNewTransactions(
  db: Database,
  accountId: number,
  rows: InsertTransaction[],
): Promise<number[]> {
  if (!rows.length) return [];
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${SYNC_LOCK}, ${accountId})`);
    const existing = await tx
      .select({ id: transaction.provider_transaction_id })
      .from(transaction)
      .where(
        and(eq(transaction.account_id, accountId), isNotNull(transaction.provider_transaction_id)),
      );
    const known = new Set(existing.map((row) => row.id));
    const fresh = rows.filter((row) => {
      if (!row.provider_transaction_id || known.has(row.provider_transaction_id)) return false;
      known.add(row.provider_transaction_id);
      return true;
    });
    const added: number[] = [];
    for (let i = 0; i < fresh.length; i += INSERT_CHUNK) {
      const inserted = await tx
        .insert(transaction)
        .values(
          fresh.slice(i, i + INSERT_CHUNK).map((row) => ({
            ...row,
            account_id: accountId,
            locked_attributes: SYNCED_TRANSACTION_LOCKED_ATTRIBUTES,
          })),
        )
        .onConflictDoNothing({
          target: [transaction.account_id, transaction.provider_transaction_id],
        })
        .returning({ id: transaction.id });
      added.push(...inserted.map((row) => row.id));
    }
    return added;
  });
}

/** Adds what is new from a bank, and follows the bank when it words a payment differently. */
export async function persistProviderTransactions(
  db: Database,
  userId: string,
  accountId: number,
  providerTxns: ProviderTransaction[],
): Promise<{ newTransactions: number }> {
  if (!providerTxns.length) return { newTransactions: 0 };

  const existingTxnRows = await db
    .select({
      id: transaction.id,
      provider_transaction_id: transaction.provider_transaction_id,
      description: transaction.description,
      locked_attributes: transaction.locked_attributes,
      reviewed_at: transaction.reviewed_at,
      category_source: transaction.category_source,
    })
    .from(transaction)
    .where(eq(transaction.account_id, accountId));

  const added = await insertNewTransactions(
    db,
    accountId,
    providerTxns.map((item) => {
      const row = toInsertTransaction(item);
      return { ...row, currency: row.currency === "RUR" ? "RUB" : row.currency };
    }),
  );
  const reworded = await refreshSyncedTransactionDescriptions(db, existingTxnRows, providerTxns);

  await enrichSyncedAccountTransactions(
    db,
    userId,
    accountId,
    providerTxns.map((t) => ({
      provider_transaction_id: t.provider_transaction_id,
      merchant_name: t.merchant_name,
      provider_category: t.provider_category,
      description: t.description,
      amount: t.amount,
    })),
    new Set(added),
  );

  // Rules and the rest look at the text, so a new text gets another look.
  const changed = [...added, ...reworded];
  if (changed.length) {
    await applyRulesToTransactions(db, userId, changed);
    await enrichUserTransactions(db, userId);
  }
  // Also when nothing is new: the model may have been unavailable until now.
  await queueCategories(userId);

  return { newTransactions: added.length };
}

async function refreshSyncedTransactionDescriptions(
  db: Database,
  existingRows: {
    id: number;
    provider_transaction_id: string | null;
    description: string;
    locked_attributes: Record<string, boolean> | null;
    reviewed_at: Date | null;
    category_source: string | null;
  }[],
  providerTxns: ProviderTransaction[],
): Promise<number[]> {
  const existingByProviderId = new Map(
    existingRows
      .filter((row) => row.provider_transaction_id)
      .map((row) => [row.provider_transaction_id!, row]),
  );
  const now = new Date();
  const recategorizeByDescription = new Map<string, number[]>();
  const keepCategoryByDescription = new Map<string, number[]>();

  for (const txn of providerTxns) {
    if (!txn.provider_transaction_id) continue;
    const existing = existingByProviderId.get(txn.provider_transaction_id);
    if (!existing || existing.description === txn.description) continue;
    const target =
      existing.reviewed_at ||
      existing.category_source === "user" ||
      isFieldLocked(existing.locked_attributes, "category_id")
        ? keepCategoryByDescription
        : recategorizeByDescription;
    const ids = target.get(txn.description) ?? [];
    ids.push(existing.id);
    target.set(txn.description, ids);
  }

  for (const [description, ids] of recategorizeByDescription) {
    await db
      .update(transaction)
      .set({ description, category_id: null, category_source: null, updated_at: now })
      .where(inArray(transaction.id, ids));
  }
  for (const [description, ids] of keepCategoryByDescription) {
    await db
      .update(transaction)
      .set({ description, updated_at: now })
      .where(inArray(transaction.id, ids));
  }
  return [...recategorizeByDescription.values()].flat();
}
