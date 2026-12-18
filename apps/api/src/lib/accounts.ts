import { waitUntil } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";

import { type Account, account, type InsertAccount } from "../db/schema/accounts";
import { accountBalance } from "../db/schema/balances";
import { AccountSubtypeEnum, AccountTypeEnum } from "../db/schema/enums";
import { CASH_SUBTYPES, keepValueBeforeEdit, recordBalances, stateBalance } from "./balances";
import { latestDay, todayUtcDate } from "./calendar-dates";
import { cleanupAccountDocuments } from "./cleanup-documents";
import type { Database } from "./db";
import { canHoldInvestments, pricedValue, refreshParentValue, valueAfterUpdate } from "./holdings";
import { filterLockedUpdate } from "./locked-attributes";
import { ServiceError } from "./service-error";
import { deliverUserWebhookEvents, type UserWebhookEventType } from "./user-webhooks";

/** Every change to an account by the user, from the API or an assistant, goes through here. */

export const subtypeToType: Record<AccountSubtypeEnum, AccountTypeEnum> = {
  [AccountSubtypeEnum.depository]: AccountTypeEnum.asset,
  [AccountSubtypeEnum.brokerage]: AccountTypeEnum.asset,
  [AccountSubtypeEnum.crypto]: AccountTypeEnum.asset,
  [AccountSubtypeEnum.property]: AccountTypeEnum.asset,
  [AccountSubtypeEnum.vehicle]: AccountTypeEnum.asset,
  [AccountSubtypeEnum.creditcard]: AccountTypeEnum.liability,
  [AccountSubtypeEnum.loan]: AccountTypeEnum.liability,
  [AccountSubtypeEnum.stock]: AccountTypeEnum.asset,
};

type NewAccount = Omit<
  InsertAccount,
  "id" | "user_id" | "type" | "value" | "created_at" | "updated_at"
> & { value?: string | null };

function announce(db: Database, userId: string, event: UserWebhookEventType, row: Account): void {
  waitUntil(deliverUserWebhookEvents(db, userId, event, { account: row }));
}

/** What is owed is kept below zero, whichever way it was typed. */
export function signedFor(type: AccountTypeEnum, value: string): string {
  return type === AccountTypeEnum.liability && Number(value) > 0 ? `-${value}` : value;
}

export async function getAccount(db: Database, userId: string, id: number): Promise<Account> {
  const found = await db.query.account.findFirst({ where: { id, user_id: userId } });
  if (!found) throw new ServiceError(404, "Account not found");
  return found;
}

export async function createAccount(
  db: Database,
  userId: string,
  fields: NewAccount,
): Promise<Account> {
  if (fields.parent != null && !(await canHoldInvestments(db, userId, fields.parent))) {
    throw new ServiceError(404, "Investment account not found");
  }
  const type = subtypeToType[fields.subtype];
  const value = (await pricedValue(db, fields)) ?? fields.value ?? "0";
  const [created] = await db
    .insert(account)
    .values({ ...fields, user_id: userId, type, value: signedFor(type, value) })
    .returning();
  if (takesValuations(created!)) {
    await stateBalance(db, created!.id, todayUtcDate(), created!.value);
  } else {
    await recordBalances(db, { accountId: created!.id });
  }
  await refreshParent(db, userId, created!.parent);
  announce(db, userId, "account.created", created!);
  return created!;
}

export async function updateAccount(
  db: Database,
  userId: string,
  id: number,
  patch: Partial<Omit<NewAccount, "parent">>,
): Promise<Account> {
  const existing = await getAccount(db, userId, id);
  const { allowed, blocked } = filterLockedUpdate(
    patch as Record<string, unknown>,
    existing.locked_attributes,
  );
  if (blocked.length) {
    throw new ServiceError(409, `Cannot update locked attributes: ${blocked.join(", ")}`);
  }
  const { value: stated, ...change } = allowed as typeof patch;
  const type = change.subtype ? subtypeToType[change.subtype] : existing.type;
  // Looked up before anything is locked, because a price can take a while.
  const value = signedFor(
    type,
    await valueAfterUpdate(db, existing, change, stated ?? existing.value),
  );
  const isRevalued = Number(value) !== Number(existing.value) || change.units !== undefined;

  const updated = await db.transaction(async (tx) => {
    if (isRevalued) await keepValueBeforeEdit(tx, existing);
    const [row] = await tx
      .update(account)
      .set({
        ...change,
        type,
        // Left out otherwise, or it would undo a payment that came in just now.
        ...(isRevalued && { value }),
        updated_at: new Date(),
      })
      .where(and(eq(account.id, id), eq(account.user_id, userId)))
      .returning();
    if (!row) throw new ServiceError(404, "Account not found");
    if (isRevalued) {
      if (takesValuations(row)) await stateBalance(tx, id, todayUtcDate(), row.value);
      else await recordBalances(tx, { accountId: id });
    }
    return row;
  });
  await refreshParent(db, userId, updated.parent);
  announce(db, userId, "account.updated", updated);
  return updated;
}

/**
 * Deletes an account with everything in it. Ones from a connection go when that is disconnected,
 * or they would be back with the next update.
 */
export async function deleteAccount(db: Database, userId: string, id: number): Promise<void> {
  const existing = await getAccount(db, userId, id);
  if (existing.institution_connection_id != null) {
    throw new ServiceError(
      409,
      "This account comes from a connection. Disconnect it under Settings → Connections to remove it.",
    );
  }
  await cleanupAccountDocuments(db, userId, id);
  await db.delete(account).where(and(eq(account.id, id), eq(account.user_id, userId)));
  await refreshParent(db, userId, existing.parent);
  announce(db, userId, "account.deleted", existing);
}

async function refreshParent(db: Database, userId: string, parentId: number | null) {
  if (parentId == null) return;
  const before = await db.query.account.findFirst({ where: { id: parentId, user_id: userId } });
  if (!before) return;
  await keepValueBeforeEdit(db, before);
  await refreshParentValue(db, userId, parentId);
  await recordBalances(db, { accountId: parentId });
}

/** A house or a car: worth what the user says, with nothing else to work it out from. */
export function takesValuations(
  item: Pick<Account, "subtype" | "ticker" | "units" | "institution_connection_id">,
): boolean {
  const isPriced = !!item.ticker?.trim() && Number(item.units) > 0;
  return (
    item.institution_connection_id == null && !isPriced && !CASH_SUBTYPES.includes(item.subtype)
  );
}

async function accountForValuations(db: Database, userId: string, id: number): Promise<Account> {
  const found = await getAccount(db, userId, id);
  if (!takesValuations(found)) {
    throw new ServiceError(400, "The value of this account is kept up to date by itself");
  }
  if (found.subtype === AccountSubtypeEnum.brokerage) {
    const child = await db.query.account.findFirst({ where: { parent: id } });
    if (child) throw new ServiceError(400, "This account is worth what is in it");
  }
  return found;
}

/** The values the user filled in themselves, newest first. */
export async function listValuations(db: Database, userId: string, id: number) {
  await getAccount(db, userId, id);
  return db.query.accountBalance.findMany({
    where: { account_id: id, source: "stated" },
    columns: { date: true, value: true },
    orderBy: { date: "desc" },
  });
}

/** Saves what something was worth on a day. The newest one is what it is worth now. */
export async function saveValuation(
  db: Database,
  userId: string,
  id: number,
  { date: given, value }: { date: string; value: string },
): Promise<void> {
  const found = await accountForValuations(db, userId, id);
  const today = todayUtcDate();
  if (given > latestDay()) throw new ServiceError(400, "That day is still to come");
  const date = given > today ? today : given;
  if (date === today) {
    await updateAccount(db, userId, id, { value });
    // Also when it stayed the same: the user looked at it.
    await stateBalance(db, id, today, signedFor(found.type, value));
    return;
  }
  // A value from the past says nothing about now, so today's is written down next to it.
  await recordBalances(db, { accountId: id });
  await stateBalance(db, id, date, signedFor(found.type, value));
}

export async function deleteValuation(
  db: Database,
  userId: string,
  id: number,
  date: string,
): Promise<void> {
  await accountForValuations(db, userId, id);
  const removed = await db
    .delete(accountBalance)
    .where(
      and(
        eq(accountBalance.account_id, id),
        eq(accountBalance.date, date),
        eq(accountBalance.source, "stated"),
      ),
    )
    .returning();
  if (!removed.length) throw new ServiceError(404, "There is no value for that day");
}
