import { waitUntil } from "cloudflare:workers";
import { and, eq, inArray } from "drizzle-orm";

import { account } from "../db/schema/accounts";
import { document } from "../db/schema/documents";
import { DocumentEntityTypeEnum } from "../db/schema/enums";
import { transaction, type Transaction, type TransactionKind } from "../db/schema/transactions";
import { type BalanceChange, changeBalance } from "./balances";
import { utcDateKey } from "./calendar-dates";
import { cleanupEntityDocuments } from "./cleanup-documents";
import type { Database } from "./db";
import { followersOf, moveFollowers } from "./follow-choice";
import { filterLockedUpdate, valuesEquivalent } from "./locked-attributes";
import { fileNewTransaction } from "./rules";
import { isUniqueViolation, ServiceError } from "./service-error";
import { setTransactionTags, validateTagIds } from "./tags";
import { reconsider, unlinkTransfers } from "./transfers";
import { deliverUserWebhookEvents } from "./user-webhooks";

/*
 * Every change to a transaction by the user goes through here, whether it comes from the API or
 * from an assistant: ownership, the account's balance, the other side of a transfer, webhooks.
 */

export type TransactionFields = {
  account_id: number;
  amount: string;
  currency: string;
  timestamp: string | Date;
  description: string;
  notes?: string;
  category_id?: number | null;
  merchant_id?: number | null;
  kind?: TransactionKind;
  provider_transaction_id?: string | null;
  documents?: string[] | null;
  tag_ids?: number[];
};

/** A bank's own transactions come back with the next update, so they can't be deleted. */
export function isFromBank(row: Pick<Transaction, "locked_attributes">): boolean {
  return Object.keys(row.locked_attributes ?? {}).length > 0;
}

export async function getTransaction(db: Database, userId: string, id: number) {
  const row = await db.query.transaction.findFirst({
    where: { id, account: { user_id: userId } },
    with: { transactionTags: { with: { tag: true } } },
  });
  if (!row) throw new ServiceError(404, "Transaction not found");
  const link =
    row.kind === "transfer" &&
    (await db.query.transfer.findFirst({
      where: { OR: [{ outflow_id: id }, { inflow_id: id }] },
    }));
  const otherId = link && (link.outflow_id === id ? link.inflow_id : link.outflow_id);
  const other = otherId
    ? await db.query.transaction.findFirst({
        where: { id: otherId },
        with: { transactionTags: { with: { tag: true } } },
      })
    : undefined;
  return { ...withTags(row), other_side: other ? withTags(other) : null };
}

export function withTags<T extends { transactionTags?: { tag: unknown }[] }>(row: T) {
  const { transactionTags, ...rest } = row;
  return { ...rest, tags: (transactionTags ?? []).map((item) => item.tag).filter(Boolean) };
}

async function checkReferences(
  db: Database,
  userId: string,
  fields: Pick<TransactionFields, "category_id" | "merchant_id" | "tag_ids">,
): Promise<void> {
  if (fields.category_id != null) {
    const found = await db.query.category.findFirst({
      where: { id: fields.category_id, user_id: userId },
    });
    if (!found) throw new ServiceError(404, "Category not found");
  }
  if (fields.merchant_id != null) {
    const found = await db.query.merchant.findFirst({
      where: { id: fields.merchant_id, user_id: userId },
    });
    if (!found) throw new ServiceError(404, "Merchant not found");
  }
  if (fields.tag_ids && !(await validateTagIds(db, userId, fields.tag_ids))) {
    throw new ServiceError(404, "One or more tags were not found");
  }
}

function checkCurrency(currency: string, target: { currency: string }): void {
  if (currency === target.currency) return;
  throw new ServiceError(
    400,
    `Transaction currency (${currency}) must match account currency (${target.currency})`,
  );
}

function toDate(value: string | Date): Date {
  return typeof value === "string" ? new Date(value) : value;
}

function announce(
  db: Database,
  userId: string,
  event: "transaction.created" | "transaction.updated" | "transaction.deleted",
  row: unknown,
): void {
  waitUntil(deliverUserWebhookEvents(db, userId, event, { transaction: row }));
}

function duplicateAware(error: unknown): never {
  if (isUniqueViolation(error)) {
    throw new ServiceError(409, "This account already has a transaction with that provider id");
  }
  throw error;
}

export async function createTransaction(db: Database, userId: string, fields: TransactionFields) {
  await checkReferences(db, userId, fields);
  const timestamp = toDate(fields.timestamp);
  const id = await db
    .transaction(async (tx) => {
      const [owner] = await tx
        .select()
        .from(account)
        .where(and(eq(account.id, fields.account_id), eq(account.user_id, userId)))
        .for("update");
      if (!owner) throw new ServiceError(404, "Account not found");
      checkCurrency(fields.currency, owner);

      const isDecided = fields.category_id != null || (fields.kind ?? "standard") !== "standard";
      const [created] = await tx
        .insert(transaction)
        .values({
          account_id: owner.id,
          amount: fields.amount,
          currency: fields.currency,
          timestamp,
          description: fields.description,
          notes: fields.notes ?? "",
          category_id: fields.category_id,
          category_source: fields.category_id != null ? "user" : null,
          kind: fields.kind,
          // A category or a kind someone chose is not for us to work out again.
          reviewed_at: isDecided ? new Date() : null,
          merchant_id: fields.merchant_id,
          provider_transaction_id: fields.provider_transaction_id || null,
          documents: fields.documents || null,
        })
        .returning({ id: transaction.id, amount: transaction.amount });
      if (keepsOwnBalance(owner)) {
        await changeBalance(tx, owner.id, [
          { date: utcDateKey(timestamp), amount: created!.amount },
        ]);
      }
      if (fields.tag_ids?.length) await setTransactionTags(tx, created!.id, fields.tag_ids);
      return created!.id;
    })
    .catch(duplicateAware);

  if (fields.category_id == null && (fields.kind ?? "standard") === "standard") {
    await fileNewTransaction(db, userId, id);
  }
  const full = await getTransaction(db, userId, id);
  announce(db, userId, "transaction.created", full);
  return full;
}

/** A connected account gets its balance from the bank, whatever is changed here. */
function keepsOwnBalance(item: { institution_connection_id: number | null }): boolean {
  return item.institution_connection_id == null;
}

export async function updateTransaction(
  db: Database,
  userId: string,
  id: number,
  patch: Partial<TransactionFields>,
) {
  await checkReferences(db, userId, patch);
  const { tag_ids: tagIds, ...fields } = patch;

  const { others, isRefiled } = await db
    .transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(transaction)
        .where(
          and(
            eq(transaction.id, id),
            inArray(
              transaction.account_id,
              tx.select({ id: account.id }).from(account).where(eq(account.user_id, userId)),
            ),
          ),
        )
        .for("update");
      if (!existing) throw new ServiceError(404, "Transaction not found");

      const { allowed, blocked } = filterLockedUpdate(
        fields as Record<string, unknown>,
        existing.locked_attributes,
        existing,
      );
      if (blocked.length) {
        throw new ServiceError(409, `Cannot update locked attributes: ${blocked.join(", ")}`);
      }
      const { timestamp, ...change } = allowed as typeof fields;
      const next = {
        ...existing,
        ...change,
        timestamp: timestamp ? toDate(timestamp) : existing.timestamp,
      };

      // Always in the same order, so two changes at once can't wait for each other.
      const accounts = await tx
        .select()
        .from(account)
        .where(
          and(
            inArray(account.id, [existing.account_id, next.account_id]),
            eq(account.user_id, userId),
          ),
        )
        .orderBy(account.id)
        .for("update");
      const target = accounts.find((item) => item.id === next.account_id);
      if (!target) throw new ServiceError(404, "Account not found");
      checkCurrency(next.currency, target);

      const isMoved =
        next.account_id !== existing.account_id ||
        !valuesEquivalent(next.amount, existing.amount) ||
        utcDateKey(next.timestamp) !== utcDateKey(existing.timestamp);
      if (isMoved) {
        for (const item of accounts) {
          if (!keepsOwnBalance(item)) continue;
          const changes: BalanceChange[] = [];
          if (item.id === existing.account_id) {
            changes.push({
              date: utcDateKey(existing.timestamp),
              amount: negated(existing.amount),
            });
          }
          if (item.id === next.account_id) {
            changes.push({ date: utcDateKey(next.timestamp), amount: String(next.amount) });
          }
          await changeBalance(tx, item.id, changes);
        }
      }

      await tx
        .update(transaction)
        .set({
          account_id: next.account_id,
          amount: next.amount,
          currency: next.currency,
          timestamp: next.timestamp,
          description: next.description,
          notes: next.notes ?? "",
          category_id: next.category_id,
          merchant_id: next.merchant_id,
          kind: next.kind,
          documents: next.documents,
          provider_transaction_id: next.provider_transaction_id,
          ...decision(existing, change),
          // A merchant someone picked is no longer the rule's to take back.
          ...(next.merchant_id !== existing.merchant_id && {
            merchant_by_rule: false,
            merchant_before_rule: null,
          }),
          updated_at: new Date(),
        })
        .where(eq(transaction.id, id));
      if (tagIds) await setTransactionTags(tx, id, tagIds);

      const isStillTransfer =
        next.kind === "transfer" &&
        next.account_id === existing.account_id &&
        valuesEquivalent(next.amount, existing.amount);
      return {
        others: isStillTransfer ? [] : await unlinkTransfers(tx, [id]),
        // Saving a note sends the same category along, which isn't a new choice.
        isRefiled: next.category_id !== existing.category_id,
      };
    })
    .catch(duplicateAware);
  await reconsider(db, userId, others);

  const full = await getTransaction(db, userId, id);
  if (isRefiled && patch.category_id != null) {
    const followers = await followersOf(db, userId, [id], patch.category_id);
    if (followers) await moveFollowers(db, followers, patch.category_id);
  }
  announce(db, userId, "transaction.updated", full);
  return full;
}

function negated(amount: string): string {
  return amount.startsWith("-") ? amount.slice(1) : `-${amount}`;
}

/** Who decided the category, and whether the transaction still needs a look. */
function decision(
  existing: Transaction,
  change: Partial<TransactionFields>,
): Pick<Transaction, "category_source" | "reviewed_at"> & { rule_id?: null } {
  const now = new Date();
  const kind = change.kind ?? existing.kind;
  // The newest choice counts for a shop, so another change doesn't make an old one new.
  const checked = existing.reviewed_at ?? now;
  const kept = { category_source: existing.category_source, reviewed_at: existing.reviewed_at };
  if (change.category_id === undefined) {
    return kind === existing.kind ? kept : { ...kept, reviewed_at: checked };
  }
  if (change.category_id === existing.category_id) {
    const isDecided = change.category_id != null || kind !== existing.kind;
    return isDecided ? { ...kept, reviewed_at: checked } : kept;
  }
  if (change.category_id != null)
    return { category_source: "user", rule_id: null, reviewed_at: now };
  // Without its category it has to be looked at again, unless it doesn't need one.
  return { category_source: null, rule_id: null, reviewed_at: kind === "standard" ? null : now };
}

/**
 * Deletes transactions and takes them out of the balance of accounts the user keeps. The bank's
 * own ones are left alone.
 */
export async function deleteTransactions(
  db: Database,
  userId: string,
  ids: number[],
  options: { updateBalance?: boolean } = {},
): Promise<{ deleted: Transaction[]; skipped: number }> {
  if (!ids.length) return { deleted: [], skipped: 0 };
  const { removed, others } = await db.transaction(async (tx) => {
    const rows = await tx
      .select({ row: transaction, connection: account.institution_connection_id })
      .from(transaction)
      .innerJoin(account, eq(transaction.account_id, account.id))
      .where(and(eq(account.user_id, userId), inArray(transaction.id, ids)))
      .orderBy(transaction.id)
      .for("update", { of: transaction });
    const mine = rows.filter(({ row }) => !isFromBank(row));
    const mineIds = mine.map(({ row }) => row.id);
    if (!mineIds.length) return { removed: [], others: [] };

    const partners = await unlinkTransfers(tx, mineIds);
    await tx.delete(transaction).where(inArray(transaction.id, mineIds));

    if (options.updateBalance ?? true) {
      const changes = new Map<number, BalanceChange[]>();
      for (const { row, connection } of mine) {
        if (connection != null) continue;
        const list = changes.get(row.account_id) ?? [];
        list.push({ date: utcDateKey(row.timestamp), amount: negated(row.amount) });
        changes.set(row.account_id, list);
      }
      for (const accountId of [...changes.keys()].toSorted((a, b) => a - b)) {
        await changeBalance(tx, accountId, changes.get(accountId)!);
      }
    }
    return { removed: mine.map(({ row }) => row), others: partners };
  });

  await removeFiles(
    db,
    userId,
    removed.map((row) => row.id),
  );
  await reconsider(db, userId, others);
  return { deleted: removed, skipped: new Set(ids).size - removed.length };
}

/** Deletes one transaction, and says why when it can't. */
export async function deleteTransaction(db: Database, userId: string, id: number): Promise<void> {
  const { deleted } = await deleteTransactions(db, userId, [id]);
  if (deleted[0]) {
    announce(db, userId, "transaction.deleted", deleted[0]);
    return;
  }
  await getTransaction(db, userId, id);
  throw new ServiceError(
    409,
    "This transaction comes from your bank, so it would be back with the next update. Only ones you added yourself can be deleted.",
  );
}

/** A file that can't be removed right now is no reason to bring the transaction back. */
async function removeFiles(db: Database, userId: string, ids: number[]): Promise<void> {
  if (!ids.length) return;
  const files = await db
    .selectDistinct({ id: document.entity_id })
    .from(document)
    .where(
      and(
        eq(document.user_id, userId),
        eq(document.entity_type, DocumentEntityTypeEnum.transaction),
        inArray(document.entity_id, ids),
      ),
    );
  for (const { id } of files) {
    try {
      await cleanupEntityDocuments(db, userId, "transaction", id);
    } catch (error) {
      console.error("[transactions] files left behind", { id, error });
    }
  }
}
