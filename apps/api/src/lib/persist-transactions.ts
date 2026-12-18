import { and, eq, inArray } from "drizzle-orm";

import { transaction } from "../db/schema/transactions";
import type { ProviderTransaction } from "../providers/types";
import { applyRulesToTransactions } from "./apply-rules";
import type { Database } from "./db";
import { enrichSyncedAccountTransactions, toInsertTransaction } from "./enrich-transaction";
import { enqueueAccountEnrichment } from "./enrich-transaction-ai";
import { enrichUserTransactions } from "./enrichment/run";
import { isFieldLocked, SYNCED_TRANSACTION_LOCKED_ATTRIBUTES } from "./locked-attributes";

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
    })
    .from(transaction)
    .where(eq(transaction.account_id, accountId));

  const knownIds = new Set(existingTxnRows.map((t) => t.provider_transaction_id).filter(Boolean));

  const newTxns = providerTxns.filter(
    (t) => t.provider_transaction_id && !knownIds.has(t.provider_transaction_id),
  );

  if (newTxns.length) {
    await db.insert(transaction).values(
      newTxns.map((t) => {
        const row = toInsertTransaction(t);
        let currency = row.currency;
        if (currency === "RUR") currency = "RUB";
        return {
          ...row,
          currency,
          locked_attributes: SYNCED_TRANSACTION_LOCKED_ATTRIBUTES,
        };
      }),
    );
  }

  await refreshSyncedTransactionDescriptions(db, existingTxnRows, providerTxns);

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
  );

  if (newTxns.length) {
    const providerIds = newTxns
      .map((t) => t.provider_transaction_id)
      .filter((id): id is string => !!id);
    if (providerIds.length) {
      const inserted = await db
        .select({ id: transaction.id })
        .from(transaction)
        .where(
          and(
            eq(transaction.account_id, accountId),
            inArray(transaction.provider_transaction_id, providerIds),
          ),
        );
      await applyRulesToTransactions(
        db,
        userId,
        inserted.map((row) => row.id),
      );
    }
  }

  if (newTxns.length) await enrichUserTransactions(db, userId);

  try {
    await enqueueAccountEnrichment(userId, accountId);
  } catch (error) {
    console.error("[sync] failed to enqueue AI enrichment", { userId, accountId, error });
  }

  return { newTransactions: newTxns.length };
}

async function refreshSyncedTransactionDescriptions(
  db: Database,
  existingRows: {
    id: number;
    provider_transaction_id: string | null;
    description: string;
    locked_attributes: Record<string, boolean> | null;
    reviewed_at: Date | null;
  }[],
  providerTxns: ProviderTransaction[],
): Promise<void> {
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
      existing.reviewed_at || isFieldLocked(existing.locked_attributes, "category_id")
        ? keepCategoryByDescription
        : recategorizeByDescription;
    const ids = target.get(txn.description) ?? [];
    ids.push(existing.id);
    target.set(txn.description, ids);
  }

  for (const [description, ids] of recategorizeByDescription) {
    await db
      .update(transaction)
      .set({ description, category_id: null, updated_at: now })
      .where(inArray(transaction.id, ids));
  }
  for (const [description, ids] of keepCategoryByDescription) {
    await db
      .update(transaction)
      .set({ description, updated_at: now })
      .where(inArray(transaction.id, ids));
  }
}
