import { and, eq, gte, sql } from "drizzle-orm";

import { account } from "../db/schema/accounts";
import { accountBalance, type BalanceSource } from "../db/schema/balances";
import { AccountSubtypeEnum } from "../db/schema/enums";
import { transaction } from "../db/schema/transactions";
import { addUtcDays, parseUtcDate, todayUtcDate, utcDateKey } from "./calendar-dates";
import type { Database } from "./db";

/** The database, or a transaction on it. */
export type Queryable = Pick<Database, "select" | "insert" | "update" | "delete" | "execute">;

/** Accounts whose balance is the sum of what happened in them. */
export const CASH_SUBTYPES: string[] = [
  AccountSubtypeEnum.depository,
  AccountSubtypeEnum.creditcard,
  AccountSubtypeEnum.loan,
];

/**
 * Writes down what every account is worth today. It runs every hour, so what stays is the value
 * at the end of the day.
 */
export async function recordBalances(
  db: Queryable,
  only: { accountId?: number; connectionId?: number } = {},
): Promise<void> {
  const today = todayUtcDate();
  await db
    .insert(accountBalance)
    .select(
      db
        .select({
          account_id: account.id,
          date: sql<string>`${today}::date`.as("date"),
          value: account.value,
          units: account.units,
          source: sql<BalanceSource>`'recorded'`.as("source"),
          updated_at: sql<Date>`now()`.as("updated_at"),
        })
        .from(account)
        .where(
          and(
            only.accountId == null ? undefined : eq(account.id, only.accountId),
            only.connectionId == null
              ? undefined
              : eq(account.institution_connection_id, only.connectionId),
          ),
        ),
    )
    .onConflictDoUpdate({
      target: [accountBalance.account_id, accountBalance.date],
      set: { value: sql`excluded.value`, units: sql`excluded.units`, updated_at: sql`now()` },
      setWhere: eq(accountBalance.source, "recorded"),
    });
}

/**
 * Call before overwriting a value by hand. An account nobody wrote anything down for yet would
 * otherwise look like it was always worth the new amount.
 */
export async function keepValueBeforeEdit(
  db: Queryable,
  item: { id: number; subtype: string; value: string; units: string | null; created_at: Date },
): Promise<void> {
  const today = todayUtcDate();
  if (utcDateKey(item.created_at) >= today) return;
  const value = CASH_SUBTYPES.includes(item.subtype)
    ? sql`${item.value}::numeric - coalesce((
        select sum(${transaction.amount}) from ${transaction}
        where ${transaction.account_id} = ${item.id}
          and ${transaction.timestamp} >= ${parseUtcDate(today).toISOString()}::timestamptz
      ), 0)`
    : item.value;
  await db
    .insert(accountBalance)
    .values({ account_id: item.id, date: addUtcDays(today, -1), value, units: item.units })
    .onConflictDoNothing();
}

/** What the user says an account was worth on a day. */
export async function stateBalance(
  db: Queryable,
  accountId: number,
  date: string,
  value: string,
): Promise<void> {
  await db
    .insert(accountBalance)
    .values({ account_id: accountId, date, value, source: "stated" })
    .onConflictDoUpdate({
      target: [accountBalance.account_id, accountBalance.date],
      set: { value, source: "stated", updated_at: sql`now()` },
    });
}

export type BalanceChange = { date: string; amount: string };

/**
 * Adds amounts to an account the user keeps. Days already written down move along from the day of
 * the payment, so a payment added later is also in the history.
 */
export async function changeBalance(
  db: Queryable,
  accountId: number,
  changes: BalanceChange[],
): Promise<void> {
  if (!changes.length) return;
  const rows = JSON.stringify(changes);
  await db
    .update(account)
    .set({
      value: sql`${account.value} + (
        select sum(amount) from jsonb_to_recordset(${rows}::jsonb) as item(amount numeric)
      )`,
      updated_at: new Date(),
    })
    .where(eq(account.id, accountId));
  const first = changes.reduce((min, item) => (item.date < min ? item.date : min), "9999-12-31");
  await db
    .update(accountBalance)
    .set({
      value: sql`${accountBalance.value} + (
        select sum(item.amount) from jsonb_to_recordset(${rows}::jsonb) as item(date date, amount numeric)
        where item.date <= ${accountBalance.date}
      )`,
    })
    .where(
      and(
        eq(accountBalance.account_id, accountId),
        eq(accountBalance.source, "recorded"),
        gte(accountBalance.date, first),
      ),
    );
}
