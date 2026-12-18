import { and, asc, desc, eq, inArray, isNull, isNotNull, gt, like } from "drizzle-orm";

import { type Account, account } from "../db/schema/accounts";
import { AccountSubtypeEnum } from "../db/schema/enums";
import { rate } from "../db/schema/rates";
import { convertAmount } from "./balance-history";
import { todayUtcDate } from "./calendar-dates";
import type { Database } from "./db";
import { getQuote, getQuotes, type Quote } from "./market";
import { readWallet, walletAddress } from "./wallets";

/** Symbols refreshed in one run. The ones waiting longest go first, so every one gets a turn. */
const SYMBOLS_PER_RUN = 40;
const WALLETS_PER_RUN = 40;

/** Converts between currencies with the newest rates there are. */
async function latestConverter(db: Database, currencies: string[]) {
  const codes = [...new Set(currencies)];
  if (codes.length < 2) return (amount: number) => amount;
  const rows = await db
    .selectDistinctOn([rate.currency_code], {
      currency_code: rate.currency_code,
      date: rate.date,
      rate: rate.rate,
    })
    .from(rate)
    .where(inArray(rate.currency_code, codes))
    .orderBy(rate.currency_code, desc(rate.date));
  const rates = rows.map((row) => ({ ...row, rate: Number(row.rate) }));
  return (amount: number, from: string, to: string) =>
    convertAmount(amount, from, to, todayUtcDate(), rates);
}

/** Whether amounts in a currency can be converted. Rates are kept per euro, so it has none. */
export async function hasRate(db: Database, currency: string): Promise<boolean> {
  if (currency === "EUR") return true;
  return (await db.query.rate.findFirst({ where: { currency_code: currency } })) != null;
}

/** Null when there is no rate: no price is better than one that is many times off. */
async function valueOf(db: Database, quote: Quote, units: number, currency: string) {
  if (quote.currency !== currency) {
    const known = await Promise.all([hasRate(db, quote.currency), hasRate(db, currency)]);
    if (known.includes(false)) return null;
  }
  const convert = await latestConverter(db, [quote.currency, currency]);
  return convert(units * quote.price, quote.currency, currency).toFixed(4);
}

type PricedFields = {
  ticker?: string | null;
  units?: string | null;
  value?: string | null;
  currency: string;
};

/**
 * What an account is worth when it says how many of something it holds. Null when it doesn't, or
 * when there is no price, and the given value should be kept.
 */
export async function pricedValue(db: Database, fields: PricedFields): Promise<string | null> {
  const units = Number(fields.units ?? 0);
  if (!fields.ticker?.trim() || !(units > 0)) return null;
  const quote = await getQuote(fields.ticker);
  return quote ? valueOf(db, quote, units, fields.currency) : null;
}

/** The value after an edit. A holding follows its price, whatever value was sent. */
export async function valueAfterUpdate(
  db: Database,
  existing: Account,
  change: Partial<PricedFields>,
  value: number,
): Promise<number> {
  if (existing.institution_connection_id != null) return value;
  const next = { ...existing, ...change };
  const units = Number(next.units ?? 0);
  if (!next.ticker || !(units > 0)) return value;

  const priced = await pricedValue(db, next);
  if (priced != null) return Number(priced);
  // No price right now: go on with the last one.
  const unitsBefore = Number(existing.units ?? 0);
  return unitsBefore > 0 ? (Number(existing.value) / unitsBefore) * units : value;
}

/** Holdings go in an investment account you keep yourself. */
export async function canHoldInvestments(
  db: Database,
  userId: string,
  accountId: number,
): Promise<boolean> {
  const found = await db.query.account.findFirst({ where: { id: accountId, user_id: userId } });
  return (
    found?.subtype === AccountSubtypeEnum.brokerage &&
    found.institution_connection_id == null &&
    found.parent == null
  );
}

/** An investment account is worth what is in it. Connected accounts get their total from the bank. */
export async function refreshParentValue(
  db: Database,
  userId: string,
  parentId: number | null | undefined,
): Promise<void> {
  if (parentId == null) return;
  const parent = await db.query.account.findFirst({ where: { id: parentId, user_id: userId } });
  if (!parent || parent.institution_connection_id != null) return;

  const children = await db.query.account.findMany({ where: { parent: parentId } });
  const convert = await latestConverter(db, [
    parent.currency,
    ...children.map((child) => child.currency),
  ]);
  const total = (amountOf: (child: (typeof children)[number]) => string | null) =>
    children
      .reduce(
        (sum, child) => sum + convert(Number(amountOf(child)), child.currency, parent.currency),
        0,
      )
      .toFixed(4);

  await db
    .update(account)
    .set({
      value: total((child) => child.value),
      // Only says something when some of it has a purchase price.
      cost: children.some((child) => child.ticker && child.cost)
        ? total((child) => child.cost ?? child.value)
        : null,
      updated_at: new Date(),
    })
    .where(eq(account.id, parentId));
}

/** Looks up what is in the wallets people follow, the ones waiting longest first. */
export async function refreshWallets(db: Database): Promise<void> {
  const wallets = await db
    .select()
    .from(account)
    .where(
      and(isNull(account.institution_connection_id), like(account.provider_account_id, "wallet:%")),
    )
    .orderBy(asc(account.updated_at))
    .limit(WALLETS_PER_RUN);
  for (const item of wallets) {
    let units = item.units;
    try {
      const wallet = await readWallet(walletAddress(item.provider_account_id)!);
      if (wallet) units = wallet.units.toFixed(8);
    } catch (error) {
      console.warn("[wallets] skipped", error instanceof Error ? error.message : error);
    }
    const value = Number(units) > 0 ? await pricedValue(db, { ...item, units }) : "0";
    // Also when nothing changed, so the next run starts with the others.
    await db
      .update(account)
      .set({ units, ...(value != null && { value }), updated_at: new Date() })
      .where(eq(account.id, item.id));
    await refreshParentValue(db, item.user_id, item.parent);
  }
}

/** Bring holdings people keep themselves up to today's prices. */
export async function refreshHoldingPrices(db: Database): Promise<number> {
  const holdings = await db
    .select({
      id: account.id,
      user_id: account.user_id,
      parent: account.parent,
      ticker: account.ticker,
      units: account.units,
      value: account.value,
      currency: account.currency,
    })
    .from(account)
    .where(
      and(
        isNull(account.institution_connection_id),
        isNotNull(account.ticker),
        gt(account.units, "0"),
      ),
    )
    .orderBy(asc(account.updated_at));

  const symbols = [...new Set(holdings.map((item) => item.ticker!.trim().toUpperCase()))]
    .filter(Boolean)
    .slice(0, SYMBOLS_PER_RUN);
  const tried = new Set(symbols);
  const quotes = await getQuotes(symbols);

  const parents = new Map<number, string>();
  let updated = 0;
  for (const item of holdings) {
    const symbol = item.ticker!.trim().toUpperCase();
    if (!tried.has(symbol)) continue;
    const quote = quotes.get(symbol);
    const value = quote ? await valueOf(db, quote, Number(item.units), item.currency) : null;
    // Also without a price, or unknown symbols would be first in line every hour.
    await db
      .update(account)
      .set({ ...(value != null && { value }), updated_at: new Date() })
      .where(eq(account.id, item.id));
    if (value == null) continue;
    if (item.parent != null) parents.set(item.parent, item.user_id);
    updated += 1;
  }
  for (const [parentId, userId] of parents) await refreshParentValue(db, userId, parentId);
  return updated;
}
