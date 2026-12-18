import { and, desc, eq, lte, type SQL, sql } from "drizzle-orm";

import { currency } from "../db/schema/currencies";
import { type Rate, rate } from "../db/schema/rates";
import { todayUtcDate } from "./calendar-dates";
import type { Database } from "./db";
import type { DayRate } from "./frankfurter";

/** The newest rate up to a day, for every currency or only some. One quick lookup for each. */
export function newestRates(
  db: Database,
  { date = todayUtcDate(), only }: { date?: string; only?: SQL } = {},
): Promise<Rate[]> {
  const newest = db
    .select()
    .from(rate)
    .where(and(eq(rate.currency_code, currency.code), lte(rate.date, date)))
    .orderBy(desc(rate.date))
    .limit(1)
    .as("newest");
  return db
    .select({
      currency_code: newest.currency_code,
      date: newest.date,
      rate: newest.rate,
    })
    .from(currency)
    .innerJoinLateral(newest, sql`true`)
    .where(only)
    .orderBy(currency.code);
}

/**
 * The newest rate of every currency on a day, as how much of it one `base` buys. Not every
 * currency gets a rate every day, so each row says which day it is from. Null when the base has none.
 */
export async function ratesOn(
  db: Database,
  { date = todayUtcDate(), base = "EUR" }: { date?: string; base?: string } = {},
): Promise<Rate[] | null> {
  const found = await newestRates(db, { date });
  if (base === "EUR" || found.length === 0) return found;

  const baseRate = Number(found.find((item) => item.currency_code === base)?.rate);
  if (!baseRate) return null;
  // Rates are kept per euro, so the euro itself isn't in the table.
  return [{ currency_code: "EUR", date, rate: "1" }, ...found].map((item) => ({
    ...item,
    rate: String(Number(item.rate) / baseRate),
  }));
}

const BATCH = 1000;

/** Saves rates of the currencies Guilders knows, and corrects the ones it has. */
export async function saveRates(db: Database, rates: DayRate[]): Promise<number> {
  const known = new Set((await db.query.currency.findMany()).map((item) => item.code));
  // One row per currency and day, or the insert would change the same row twice.
  const rows = new Map(
    rates
      .filter((item) => known.has(item.currency_code) && item.rate > 0)
      .map((item) => [
        `${item.currency_code} ${item.date}`,
        // Plain decimals: the smallest rates would print as 1e-7.
        { ...item, rate: item.rate.toFixed(8) },
      ]),
  );
  const values = [...rows.values()].filter((item) => Number(item.rate) > 0);
  for (let index = 0; index < values.length; index += BATCH) {
    await db
      .insert(rate)
      .values(values.slice(index, index + BATCH))
      .onConflictDoUpdate({
        target: [rate.currency_code, rate.date],
        set: { rate: sql`excluded.rate` },
      });
  }
  return values.length;
}
