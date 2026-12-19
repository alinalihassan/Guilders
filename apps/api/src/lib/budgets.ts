import { and, eq, gte, inArray, lt, min, ne, sql } from "drizzle-orm";

import { account } from "../db/schema/accounts";
import { type Category, category } from "../db/schema/categories";
import { transaction } from "../db/schema/transactions";
import { addUtcDays, parseUtcDate, todayUtcDate } from "./calendar-dates";
import type { Database } from "./db";
import { expectedDates } from "./enrichment/recurring";
import { ServiceError } from "./service-error";
import {
  addUtcMonths,
  getRecurring,
  incomeSum,
  loadConverter,
  monthsBetween,
  spendingSum,
} from "./transaction-query";

/** How many full months say what someone usually spends. */
const USUAL_MONTHS = 6;

const cents = (amount: number) => Math.round(amount * 100) / 100;

/** The middle one, so a single new sofa doesn't make furniture a monthly cost. */
function median(amounts: number[]): number {
  if (!amounts.length) return 0;
  const sorted = amounts.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/**
 * How a month (YYYY-MM) goes against the budgets, and what is spent outside them. A budget covers
 * its subcategories too, so the totals only count the outermost ones.
 */
export async function getBudgets(
  db: Database,
  userId: string,
  userCurrency: string,
  month: string,
) {
  const start = `${month}-01`;
  const since = `${addUtcMonths(start, -USUAL_MONTHS)}-01`;
  const until = `${addUtcMonths(start, 1)}-01`;
  const today = todayUtcDate();
  const isNow = today.startsWith(month);

  const [categories, rows, [first], convert, recurring] = await Promise.all([
    db.query.category.findMany({ where: { user_id: userId } }),
    db
      .select({
        month: sql<string>`to_char(${transaction.timestamp} at time zone 'UTC', 'YYYY-MM')`,
        categoryId: transaction.category_id,
        currency: transaction.currency,
        spending: spendingSum,
        income: incomeSum,
      })
      .from(transaction)
      .innerJoin(account, eq(transaction.account_id, account.id))
      .where(
        and(
          eq(account.user_id, userId),
          ne(transaction.kind, "transfer"),
          gte(transaction.timestamp, parseUtcDate(since)),
          lt(transaction.timestamp, parseUtcDate(until)),
        ),
      )
      .groupBy(sql`1`, transaction.category_id, transaction.currency),
    db
      .select({ at: min(transaction.timestamp) })
      .from(transaction)
      .innerJoin(account, eq(transaction.account_id, account.id))
      .where(eq(account.user_id, userId)),
    loadConverter(db, userId, userCurrency),
    // Only the month that is still going has anything to come.
    isNow ? getRecurring(db, userId, userCurrency) : [],
  ]);

  // Months before the data starts say nothing, and neither does one that it starts halfway.
  const fullMonths = monthsBetween(since, addUtcDays(start, -1)).filter(
    (item) => first?.at != null && first.at < parseUtcDate(`${item}-08`),
  );
  const spending = new Map<number | null, Map<string, number>>();
  const income = new Map<string, number>();
  for (const row of rows) {
    const byMonth = spending.get(row.categoryId) ?? new Map<string, number>();
    const spent = convert(Number(row.spending), row.currency);
    byMonth.set(row.month, (byMonth.get(row.month) ?? 0) + spent);
    spending.set(row.categoryId, byMonth);
    income.set(row.month, (income.get(row.month) ?? 0) + convert(Number(row.income), row.currency));
  }
  const upcoming = new Map<number | null, number>();
  for (const item of recurring) {
    if (item.last_amount >= 0) continue;
    const times = expectedDates(item.next_date, item.cadence, addUtcDays(until, -1)).length;
    if (!times) continue;
    const amount = convert(-item.last_amount, item.currency) * times;
    upcoming.set(item.category_id, (upcoming.get(item.category_id) ?? 0) + amount);
  }

  const children = new Map<number | null, Category[]>();
  for (const item of categories) {
    children.set(item.parent_id, [...(children.get(item.parent_id) ?? []), item]);
  }
  const familyOf = (id: number): number[] => [
    id,
    ...(children.get(id) ?? []).flatMap((item) => familyOf(item.id)),
  ];
  const figures = (ids: (number | null)[]) => {
    const inMonth = (key: string) =>
      ids.reduce<number>((sum, id) => sum + (spending.get(id)?.get(key) ?? 0), 0);
    return {
      spent: cents(Math.max(0, inMonth(month))),
      upcoming: cents(ids.reduce<number>((sum, id) => sum + (upcoming.get(id) ?? 0), 0)),
      usual: cents(Math.max(0, median(fullMonths.map(inMonth)))),
    };
  };

  const byId = new Map(categories.map((item) => [item.id, item]));
  const hasBudget = (item: Category) =>
    item.classification === "expense" && Number(item.monthly_budget) > 0;
  /** The closest budget around this category, not counting its own. */
  const budgetAround = (item: Category): number | null => {
    for (
      let parent = byId.get(item.parent_id ?? 0);
      parent;
      parent = byId.get(parent.parent_id ?? 0)
    )
      if (hasBudget(parent)) return parent.id;
    return null;
  };

  const budgets = categories
    .filter(hasBudget)
    .map((item) => ({
      category_id: item.id,
      within_id: budgetAround(item),
      budget: Number(item.monthly_budget),
      ...figures(familyOf(item.id)),
    }))
    .toSorted((a, b) => b.spent / b.budget - a.spent / a.budget);

  /** A category without a budget, together with its subcategories unless one of those has one. */
  const outside = (item: Category): { category_id: number | null; ids: (number | null)[] }[] => {
    if (hasBudget(item)) return [];
    const family = familyOf(item.id);
    if (!family.some((id) => hasBudget(byId.get(id)!))) {
      return [{ category_id: item.id, ids: family }];
    }
    const below = (children.get(item.id) ?? []).flatMap(outside);
    return [{ category_id: item.id, ids: [item.id] }, ...below];
  };
  const others = [
    ...(children.get(null) ?? [])
      .filter((item) => item.classification === "expense")
      .flatMap(outside),
    { category_id: null, ids: [null] },
  ]
    .map(({ category_id, ids }) => ({ category_id, ...figures(ids) }))
    .filter((item) => item.spent > 0 || item.usual > 0 || item.upcoming > 0)
    .toSorted((a, b) => b.usual - a.usual || b.spent - a.spent);

  const total = (list: { spent: number; upcoming: number }[]) => ({
    spent: cents(list.reduce((sum, item) => sum + item.spent, 0)),
    upcoming: cents(list.reduce((sum, item) => sum + item.upcoming, 0)),
  });
  const outermost = budgets.filter((item) => item.within_id == null);
  return {
    currency: userCurrency,
    total: {
      budget: cents(outermost.reduce((sum, item) => sum + item.budget, 0)),
      ...total(outermost),
    },
    outside: {
      ...total(others),
      usual: cents(others.reduce((sum, item) => sum + item.usual, 0)),
    },
    usual_income: cents(median(fullMonths.map((key) => income.get(key) ?? 0))),
    budgets,
    others,
  };
}

/** Sets, changes or (with null) takes away monthly budgets, all or none of them. */
export async function setBudgets(
  db: Database,
  userId: string,
  changes: { category_id: number; budget: string | null }[],
) {
  const wanted = new Map(changes.map((item) => [item.category_id, item.budget]));
  const own = await db
    .select({ id: category.id, classification: category.classification })
    .from(category)
    .where(and(eq(category.user_id, userId), inArray(category.id, [...wanted.keys()])));
  if (own.length !== wanted.size) throw new ServiceError(404, "Category not found");
  if (own.some((item) => item.classification !== "expense" && wanted.get(item.id) != null)) {
    throw new ServiceError(400, "Only categories for money out can have a budget");
  }
  const amounts = sql.join(
    [...wanted].map(([id, budget]) => sql`when ${id}::int then ${budget}::numeric`),
    sql` `,
  );
  // One statement, so a half-saved plan can't happen.
  await db
    .update(category)
    .set({ monthly_budget: sql`case ${category.id} ${amounts} end`, updated_at: new Date() })
    .where(and(eq(category.user_id, userId), inArray(category.id, [...wanted.keys()])));
}
