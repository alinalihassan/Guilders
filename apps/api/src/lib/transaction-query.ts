import {
  and,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  lte,
  min,
  notInArray,
  or,
  sql,
} from "drizzle-orm";

import { account } from "../db/schema/accounts";
import { category } from "../db/schema/categories";
import { currency } from "../db/schema/currencies";
import { merchant } from "../db/schema/merchants";
import { recurringDecision, recurringPlan } from "../db/schema/recurring";
import { transaction } from "../db/schema/transactions";
import { transfer } from "../db/schema/transfers";
import {
  addUtcDays,
  eachUtcDateInclusive,
  parseUtcDate,
  previousPeriod,
  todayUtcDate,
} from "./calendar-dates";
import type { Database } from "./db";
import { parseDescription } from "./enrichment/parse-description";
import {
  detectRecurring,
  followPlan,
  planKey,
  type RecurringPayment,
} from "./enrichment/recurring";
import { newestRates } from "./rates";

export type TransactionFilters = {
  from?: string;
  to?: string;
  q?: string;
  account?: number;
  /** Zero finds the ones without a category. */
  category?: number;
  merchant?: number;
  type?: "spending" | "income" | "transfer" | "refund";
  review?: boolean;
};

/** Still filed under "Other" or nothing at all, and the user hasn't looked at it yet. */
const needsReview = and(
  isNull(transaction.reviewed_at),
  eq(transaction.kind, "standard"),
  or(isNull(transaction.category_id), ilike(category.name, "other%")),
);

function whereFor(userId: string, filters: TransactionFilters) {
  const pattern = filters.q ? `%${filters.q.replace(/[\\%_]/g, "\\$&")}%` : null;
  return and(
    eq(account.user_id, userId),
    filters.from ? gte(transaction.timestamp, parseUtcDate(filters.from)) : undefined,
    filters.to ? lt(transaction.timestamp, parseUtcDate(addUtcDays(filters.to, 1))) : undefined,
    filters.account ? eq(transaction.account_id, filters.account) : undefined,
    filters.merchant ? eq(transaction.merchant_id, filters.merchant) : undefined,
    filters.category === 0 ? isNull(transaction.category_id) : undefined,
    filters.category
      ? or(eq(category.id, filters.category), eq(category.parent_id, filters.category))
      : undefined,
    filters.type === "spending"
      ? and(eq(transaction.kind, "standard"), lt(transaction.amount, "0"))
      : filters.type === "income"
        ? and(eq(transaction.kind, "standard"), gte(transaction.amount, "0"))
        : filters.type
          ? eq(transaction.kind, filters.type)
          : undefined,
    filters.review ? needsReview : undefined,
    pattern
      ? or(
          ilike(transaction.description, pattern),
          ilike(transaction.notes, pattern),
          ilike(merchant.name, pattern),
          ilike(category.name, pattern),
          ilike(sql`${transaction.amount}::text`, pattern),
        )
      : undefined,
  );
}

/** Spending is what went out minus what came back; transfers count as neither. */
export const spendingSum = sql<string>`coalesce(sum(case
  when ${transaction.kind} = 'refund' or (${transaction.kind} = 'standard' and ${transaction.amount} < 0)
  then -${transaction.amount} else 0 end), 0)`;
export const incomeSum = sql<string>`coalesce(sum(case
  when ${transaction.kind} = 'standard' and ${transaction.amount} > 0
  then ${transaction.amount} else 0 end), 0)`;

/** The account on the other side of each transfer. */
async function otherAccountsOf(db: Database, ids: number[]): Promise<Map<number, number>> {
  if (!ids.length) return new Map();
  const other = db
    .select({ id: transfer.outflow_id, other: transfer.inflow_id })
    .from(transfer)
    .where(inArray(transfer.outflow_id, ids))
    .union(
      db
        .select({ id: transfer.inflow_id, other: transfer.outflow_id })
        .from(transfer)
        .where(inArray(transfer.inflow_id, ids)),
    )
    .as("other");
  const rows = await db
    .select({ id: other.id, accountId: transaction.account_id })
    .from(other)
    .innerJoin(transaction, eq(transaction.id, other.other));
  return new Map(rows.map((row) => [row.id, row.accountId]));
}

export async function searchTransactions(
  db: Database,
  userId: string,
  userCurrency: string,
  filters: TransactionFilters,
  page: { limit: number; offset: number },
) {
  const where = whereFor(userId, filters);
  const [rows, totals, convert] = await Promise.all([
    db
      .select({ transaction, merchant })
      .from(transaction)
      .innerJoin(account, eq(transaction.account_id, account.id))
      .leftJoin(category, eq(transaction.category_id, category.id))
      .leftJoin(merchant, eq(transaction.merchant_id, merchant.id))
      .where(where)
      .orderBy(desc(transaction.timestamp), desc(transaction.id))
      .limit(page.limit)
      .offset(page.offset),
    db
      .select({
        currency: transaction.currency,
        count: sql<number>`count(*)::int`,
        spending: spendingSum,
        income: incomeSum,
      })
      .from(transaction)
      .innerJoin(account, eq(transaction.account_id, account.id))
      .leftJoin(category, eq(transaction.category_id, category.id))
      .leftJoin(merchant, eq(transaction.merchant_id, merchant.id))
      .where(where)
      .groupBy(transaction.currency),
    loadConverter(db, userId, userCurrency),
  ]);

  const ids = rows.map((row) => row.transaction.id);
  const [tagRows, otherAccounts] = await Promise.all([
    ids.length
      ? db.query.transactionTag.findMany({
          where: { transaction_id: { in: ids } },
          with: { tag: true },
        })
      : [],
    otherAccountsOf(
      db,
      rows.filter((row) => row.transaction.kind === "transfer").map((row) => row.transaction.id),
    ),
  ]);

  return {
    items: rows.map((row) => {
      const parsed = parseDescription(row.transaction.description, Number(row.transaction.amount));
      return {
        ...row.transaction,
        merchant: row.merchant,
        title: row.merchant?.name ?? parsed.text,
        counterparty: parsed.counterparty,
        other_account_id: otherAccounts.get(row.transaction.id) ?? null,
        tags: tagRows
          .filter((item) => item.transaction_id === row.transaction.id)
          .map((item) => item.tag)
          .filter((item) => item != null),
      };
    }),
    total: totals.reduce((sum, row) => sum + row.count, 0),
    spending: totals.reduce((sum, row) => sum + convert(Number(row.spending), row.currency), 0),
    income: totals.reduce((sum, row) => sum + convert(Number(row.income), row.currency), 0),
    currency: userCurrency,
  };
}

/** Spending and income of whatever matches, for this month so far and the eleven before it. */
export async function getMonths(
  db: Database,
  userId: string,
  userCurrency: string,
  filters: Omit<TransactionFilters, "from" | "to">,
) {
  const today = todayUtcDate();
  const from = `${addUtcMonths(today, -11)}-01`;
  const monthOf = sql<string>`to_char(${transaction.timestamp} at time zone 'UTC', 'YYYY-MM')`;
  const [rows, convert] = await Promise.all([
    db
      .select({
        month: monthOf,
        currency: transaction.currency,
        spending: spendingSum,
        income: incomeSum,
      })
      .from(transaction)
      .innerJoin(account, eq(transaction.account_id, account.id))
      .leftJoin(category, eq(transaction.category_id, category.id))
      .leftJoin(merchant, eq(transaction.merchant_id, merchant.id))
      .where(whereFor(userId, { ...filters, from, to: today }))
      .groupBy(sql`1`, transaction.currency),
    loadConverter(db, userId, userCurrency),
  ]);
  const months = new Map(
    monthsBetween(from, today).map((month) => [month, { month, income: 0, spending: 0 }]),
  );
  for (const row of rows) {
    const month = months.get(row.month);
    if (!month) continue;
    month.income += convert(Number(row.income), row.currency);
    month.spending += convert(Number(row.spending), row.currency);
  }
  return { currency: userCurrency, months: [...months.values()] };
}

/** The month `count` months later, or earlier when negative, as YYYY-MM. */
export function addUtcMonths(date: string, count: number): string {
  const [year, month] = date.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1 + count, 1)).toISOString().slice(0, 7);
}

export async function countNeedsReview(db: Database, userId: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(transaction)
    .innerJoin(account, eq(transaction.account_id, account.id))
    .leftJoin(category, eq(transaction.category_id, category.id))
    .where(and(eq(account.user_id, userId), needsReview));
  return row?.count ?? 0;
}

export async function getCashFlow(
  db: Database,
  userId: string,
  userCurrency: string,
  from: string,
  to: string,
) {
  const previous = previousPeriod(from, to);
  const [rows, convert, [first]] = await Promise.all([
    db
      .select({
        month: sql<string>`to_char(${transaction.timestamp} at time zone 'UTC', 'YYYY-MM')`,
        current: sql<boolean>`${transaction.timestamp} >= ${parseUtcDate(from).toISOString()}::timestamptz`,
        categoryId: transaction.category_id,
        merchantId: transaction.merchant_id,
        currency: transaction.currency,
        count: sql<number>`count(*)::int`,
        spending: spendingSum,
        income: incomeSum,
      })
      .from(transaction)
      .innerJoin(account, eq(transaction.account_id, account.id))
      .where(
        and(
          eq(account.user_id, userId),
          notInArray(transaction.kind, ["transfer"]),
          or(
            and(
              gte(transaction.timestamp, parseUtcDate(from)),
              lt(transaction.timestamp, parseUtcDate(addUtcDays(to, 1))),
            ),
            and(
              gte(transaction.timestamp, parseUtcDate(previous.from)),
              lt(transaction.timestamp, parseUtcDate(addUtcDays(previous.to, 1))),
            ),
          ),
        ),
      )
      .groupBy(
        sql`1`,
        sql`2`,
        transaction.category_id,
        transaction.merchant_id,
        transaction.currency,
      ),
    loadConverter(db, userId, userCurrency),
    db
      .select({ at: min(transaction.timestamp) })
      .from(transaction)
      .innerJoin(account, eq(transaction.account_id, account.id))
      .where(eq(account.user_id, userId)),
  ]);

  const months = new Map<string, { month: string; income: number; spending: number }>();
  for (const month of monthsBetween(from, to)) months.set(month, { month, income: 0, spending: 0 });
  type Bucket = { id: number | null; amount: number; previous: number; count: number };
  const spendingByCategory = new Map<number | null, Bucket>();
  const incomeByCategory = new Map<number | null, Bucket>();
  const spendingByMerchant = new Map<number | null, Bucket>();
  const totals = { income: 0, spending: 0, previous_income: 0, previous_spending: 0 };

  const add = (
    target: Map<number | null, Bucket>,
    id: number | null,
    amount: number,
    current: boolean,
    count: number,
  ) => {
    if (amount === 0) return;
    const bucket = target.get(id) ?? { id, amount: 0, previous: 0, count: 0 };
    if (current) {
      bucket.amount += amount;
      bucket.count += count;
    } else {
      bucket.previous += amount;
    }
    target.set(id, bucket);
  };

  for (const row of rows) {
    const spending = convert(Number(row.spending), row.currency);
    const income = convert(Number(row.income), row.currency);
    if (row.current) {
      totals.spending += spending;
      totals.income += income;
      const month = months.get(row.month);
      if (month) {
        month.spending += spending;
        month.income += income;
      }
    } else {
      totals.previous_spending += spending;
      totals.previous_income += income;
    }
    add(spendingByCategory, row.categoryId, spending, row.current, row.count);
    add(incomeByCategory, row.categoryId, income, row.current, row.count);
    if (row.merchantId != null) {
      add(spendingByMerchant, row.merchantId, spending, row.current, row.count);
    }
  }

  const ranked = (target: Map<number | null, Bucket>) =>
    [...target.values()].toSorted((a, b) => b.amount - a.amount);

  return {
    from,
    to,
    currency: userCurrency,
    ...totals,
    // Nobody has a payment every day, so a first one within the first week counts.
    previous_complete: first?.at != null && first.at < parseUtcDate(addUtcDays(previous.from, 7)),
    months: [...months.values()],
    spending_categories: ranked(spendingByCategory),
    income_categories: ranked(incomeByCategory),
    merchants: ranked(spendingByMerchant)
      .filter((item) => item.amount > 0)
      .slice(0, 10),
  };
}

/** The same day and time a month earlier, on that month's last day when it has fewer days. */
function monthEarlier(now: Date): Date {
  const then = new Date(now);
  then.setUTCDate(1);
  then.setUTCMonth(then.getUTCMonth() - 1);
  const lastDay = new Date(Date.UTC(then.getUTCFullYear(), then.getUTCMonth() + 1, 0));
  then.setUTCDate(Math.min(now.getUTCDate(), lastDay.getUTCDate()));
  return then;
}

/**
 * What was spent up to and including each day of a month, next to the month before it. While the
 * month is still going, `previous_so_far` is what the month before had spent by this day and time:
 * a month that isn't over always spent less than a whole one.
 */
export async function getSpendingPace(
  db: Database,
  userId: string,
  userCurrency: string,
  month: string,
  now = new Date(),
) {
  const start = `${month}-01`;
  const before = `${addUtcDays(start, -1).slice(0, 7)}-01`;
  const end = `${addUtcDays(start, 31).slice(0, 7)}-01`;
  const day = sql<string>`to_char(${transaction.timestamp} at time zone 'UTC', 'YYYY-MM-DD')`;
  const isGoing = now.toISOString().startsWith(month);
  const [rows, convert, soFar] = await Promise.all([
    db
      .select({ day, currency: transaction.currency, spending: spendingSum })
      .from(transaction)
      .innerJoin(account, eq(transaction.account_id, account.id))
      .where(
        and(
          eq(account.user_id, userId),
          notInArray(transaction.kind, ["transfer"]),
          gte(transaction.timestamp, parseUtcDate(before)),
          lt(transaction.timestamp, parseUtcDate(end)),
        ),
      )
      .groupBy(sql`1`, transaction.currency),
    loadConverter(db, userId, userCurrency),
    isGoing
      ? db
          .select({ currency: transaction.currency, spending: spendingSum })
          .from(transaction)
          .innerJoin(account, eq(transaction.account_id, account.id))
          .where(
            and(
              eq(account.user_id, userId),
              notInArray(transaction.kind, ["transfer"]),
              gte(transaction.timestamp, parseUtcDate(before)),
              lte(transaction.timestamp, monthEarlier(now)),
            ),
          )
          .groupBy(transaction.currency)
      : null,
  ]);

  const byDay = new Map<string, number>();
  for (const row of rows) {
    byDay.set(row.day, (byDay.get(row.day) ?? 0) + convert(Number(row.spending), row.currency));
  }
  const addedUp = (from: string, until: string) => {
    let total = 0;
    return eachUtcDateInclusive(from, addUtcDays(until, -1)).map((date) => {
      total += byDay.get(date) ?? 0;
      return Math.round(total * 100) / 100;
    });
  };
  const previousSoFar = soFar?.reduce(
    (total, row) => total + convert(Number(row.spending), row.currency),
    0,
  );
  return {
    currency: userCurrency,
    month: addedUp(start, end),
    previous: addedUp(before, start),
    previous_so_far: previousSoFar == null ? null : Math.round(previousSoFar * 100) / 100,
  };
}

const RECURRING_LOOKBACK_DAYS = 800;

export async function getRecurring(
  db: Database,
  userId: string,
  userCurrency: string,
): Promise<(RecurringPayment & { status: "detected" | "confirmed"; monthly_converted: number })[]> {
  const today = todayUtcDate();
  const since = addUtcDays(today, -RECURRING_LOOKBACK_DAYS);
  // A plan can start before that, and is followed from there.
  const oldest = sql`least(
    ${since}::date,
    (select min(${recurringPlan.date}) from ${recurringPlan} where ${recurringPlan.user_id} = ${userId})
  )::timestamp at time zone 'UTC'`;
  const [plans, found, decisions, convert] = await Promise.all([
    db
      .select()
      .from(recurringPlan)
      .where(eq(recurringPlan.user_id, userId))
      .orderBy(recurringPlan.id),
    db
      .select({
        id: transaction.id,
        merchantId: transaction.merchant_id,
        amount: transaction.amount,
        currency: transaction.currency,
        categoryId: transaction.category_id,
        timestamp: transaction.timestamp,
      })
      .from(transaction)
      .innerJoin(account, eq(transaction.account_id, account.id))
      .where(
        and(
          eq(account.user_id, userId),
          eq(transaction.kind, "standard"),
          sql`${transaction.merchant_id} is not null`,
          sql`${transaction.timestamp} >= ${oldest}`,
        ),
      ),
    db.select().from(recurringDecision).where(eq(recurringDecision.user_id, userId)),
    loadConverter(db, userId, userCurrency),
  ]);

  const statusByKey = new Map(decisions.map((item) => [item.key, item.status]));
  const rows = found.map((row) => ({
    id: row.id,
    merchantId: row.merchantId!,
    amount: Number(row.amount),
    currency: row.currency,
    categoryId: row.categoryId,
    date: row.timestamp.toISOString().slice(0, 10),
  }));
  const merchantOf = new Map(rows.map((row) => [row.id, row.merchantId]));
  // What the user stopped still keeps its payments, or they would be detected all over again.
  const isStopped = (id: number) => statusByKey.get(planKey(id)) === "dismissed";
  const taken = new Set<number>();
  const planned = plans
    .toSorted((a, b) => Number(isStopped(a.id)) - Number(isStopped(b.id)))
    .flatMap((plan) => {
      // The payment may have moved to another merchant since.
      const merchantId = merchantOf.get(plan.transaction_id ?? 0) ?? plan.merchant_id;
      if (merchantId == null) return [];
      return followPlan(
        {
          id: plan.id,
          merchantId,
          transactionId: plan.transaction_id,
          cadence: plan.cadence,
          amount: Number(plan.amount),
          currency: plan.currency,
          date: plan.date,
        },
        rows,
        today,
        taken,
      );
    });
  const detected = detectRecurring(
    rows.filter((row) => !taken.has(row.id) && row.date >= since),
    today,
  );
  return [...planned, ...detected]
    .toSorted((a, b) => a.next_date.localeCompare(b.next_date))
    .filter((item) => statusByKey.get(item.key) !== "dismissed")
    .map((item) => ({
      ...item,
      status:
        item.plan_id != null || statusByKey.get(item.key) === "confirmed"
          ? "confirmed"
          : "detected",
      monthly_converted: convert(item.monthly_amount, item.currency),
    }));
}

/** Every transaction that matches, for changing more than fits on a page. */
export async function matchingTransactionIds(
  db: Database,
  userId: string,
  filters: TransactionFilters,
): Promise<number[]> {
  const rows = await db
    .select({ id: transaction.id })
    .from(transaction)
    .innerJoin(account, eq(transaction.account_id, account.id))
    .leftJoin(category, eq(transaction.category_id, category.id))
    .leftJoin(merchant, eq(transaction.merchant_id, merchant.id))
    .where(whereFor(userId, filters));
  return rows.map((row) => row.id);
}

/** Ids from the list that really belong to this user. */
export async function ownedTransactionIds(
  db: Database,
  userId: string,
  ids: number[],
): Promise<number[]> {
  const rows = await db
    .select({ id: transaction.id })
    .from(transaction)
    .innerJoin(account, eq(transaction.account_id, account.id))
    .where(and(eq(account.user_id, userId), inArray(transaction.id, ids)));
  return rows.map((row) => row.id);
}

export async function loadConverter(db: Database, userId: string, target: string) {
  // Some currencies aren't published any more, and an old rate beats none.
  const rows = await newestRates(db, {
    only: or(
      eq(currency.code, target),
      inArray(
        currency.code,
        db.select({ code: account.currency }).from(account).where(eq(account.user_id, userId)),
      ),
    ),
  });
  const rates = new Map(rows.map((row) => [row.currency_code, Number(row.rate)]));
  return (amount: number, from: string) => {
    if (from === target) return amount;
    return (amount * (rates.get(target) ?? 1)) / (rates.get(from) ?? 1);
  };
}

export function monthsBetween(from: string, to: string): string[] {
  const months: string[] = [];
  let [year, month] = from.split("-").map(Number) as [number, number];
  for (;;) {
    const key = `${year}-${String(month).padStart(2, "0")}`;
    if (key > to.slice(0, 7)) return months;
    months.push(key);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
}
