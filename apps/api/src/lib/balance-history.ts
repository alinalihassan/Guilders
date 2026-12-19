import { and, eq, gte, inArray, lte, min, sql, sum as sumOf } from "drizzle-orm";

import { account } from "../db/schema/accounts";
import { accountBalance } from "../db/schema/balances";
import { AccountSubtypeEnum } from "../db/schema/enums";
import { rate } from "../db/schema/rates";
import { trade } from "../db/schema/trades";
import { transaction } from "../db/schema/transactions";
import { CASH_SUBTYPES } from "./balances";
import {
  addUtcDays,
  daysBetweenUtc,
  eachUtcDateInclusive,
  parseUtcDate,
  todayUtcDate,
  utcDateKey,
} from "./calendar-dates";
import type { Database } from "./db";
import { createPriceProvider, type DailyAverageSeries } from "./yahoo-finance";

const MAX_HISTORY_DAYS = 730;

export type HistoryPoint = {
  date: string;
  balance: string;
  currency: string;
};

export type NetWorthPoint = {
  date: string;
  balance: string;
};

export type PriceProvider = (
  ticker: string,
  from: string,
  to: string,
) => Promise<DailyAverageSeries | null>;

type HistoryAccount = {
  id: number;
  type: string;
  subtype: string;
  value: string;
  currency: string;
  ticker: string | null;
  units: string | null;
  parent: number | null;
  institution_connection_id: number | null;
};

type HistoryTrade = { holding_id: number | null; date: string; units: number };

/** Everything the history of some accounts is worked out from. */
type Sources = {
  accounts: HistoryAccount[];
  transactions: Map<number, { amount: number; date: string }[]>;
  anchors: Map<number, Anchor[]>;
  trades: Map<number, HistoryTrade[]>;
  rates: RateRow[];
  prices: Map<string, DailyAverageSeries>;
};

type RateRow = { currency_code: string; date: string; rate: number };

const RATE_LOOKBACK_DAYS = 90;
const rateIndexCache = new WeakMap<RateRow[], Map<string, RateRow[]>>();

export function resolveHistoryRange(
  from: string | undefined,
  to: string | undefined,
  earliest?: string,
): { from: string; to: string } {
  const end = to ?? todayUtcDate();
  let start = from ?? earliest ?? addUtcDays(end, -365);
  if (start > end) start = end;
  if (daysBetweenUtc(start, end) > MAX_HISTORY_DAYS) {
    start = addUtcDays(end, -MAX_HISTORY_DAYS);
  }
  return { from: start, to: end };
}

/** What an account was worth at the end of a day, as far as that was written down. */
export type Anchor = { date: string; value: number; units: number | null };

/**
 * The balance on each day, worked out from the days it is known for: on from the last one before
 * it, or back from the first one when there is nothing earlier.
 */
export function cashBalancesOnDays(
  anchors: Anchor[],
  transactions: { amount: number; date: string }[],
  days: string[],
): number[] {
  const sorted = transactions.toSorted((a, b) => a.date.localeCompare(b.date));
  const addedUp: number[] = [0];
  for (const item of sorted) addedUp.push(addedUp.at(-1)! + item.amount);
  const until = (date: string) => addedUp[countUntil(sorted, date)]!;

  return days.map((day) => {
    const anchor = anchors[countUntil(anchors, day) - 1] ?? anchors[0]!;
    return anchor.value + until(day) - until(anchor.date);
  });
}

/** How many items of a list in order of date are on this day or before it. */
function countUntil(items: { date: string }[], date: string): number {
  let low = 0;
  let high = items.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (items[mid]!.date <= date) low = mid + 1;
    else high = mid;
  }
  return low;
}

export function convertAmount(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  date: string,
  rates: RateRow[],
): number {
  if (fromCurrency === toCurrency) return amount;
  const fromRate = rateOnDate(fromCurrency, date, rates);
  const toRate = rateOnDate(toCurrency, date, rates);
  return (amount * toRate) / fromRate;
}

export function signedBalance(type: string, value: number): number {
  return type === "liability" ? -Math.abs(value) : value;
}

export async function computeAccountHistory(
  db: Database,
  userId: string,
  accountId: number,
  from?: string,
  to?: string,
  priceProvider?: PriceProvider,
): Promise<HistoryPoint[] | null> {
  const accounts = await loadUserAccounts(db, userId);
  const target = accounts.find((item) => item.id === accountId);
  if (!target) return null;

  const relevant = accountSubtree(target, accounts);
  const cashIds = cashAccountIds(relevant);
  const earliest = from
    ? undefined
    : await loadEarliestDate(
        db,
        cashIds,
        relevant.map((item) => item.id),
      );
  const range = resolveHistoryRange(from, to, earlierOf(earliest, pricedSince(relevant)));
  const days = eachUtcDateInclusive(range.from, range.to);
  const sources = await loadSources(db, relevant, range, undefined, priceProvider);
  const series = seriesForAccount(target, sources, days);

  return series.map((balance, index) => ({
    date: days[index]!,
    balance: balance.toFixed(4),
    currency: target.currency,
  }));
}

export async function computeNetWorthHistory(
  db: Database,
  userId: string,
  userCurrency: string,
  from?: string,
  to?: string,
  priceProvider?: PriceProvider,
): Promise<NetWorthPoint[]> {
  const accounts = await loadUserAccounts(db, userId);
  const topLevel = accounts.filter((item) => item.parent == null);
  if (!topLevel.length) return [];

  const cashIds = cashAccountIds(accounts);
  const earliest = from
    ? undefined
    : await loadEarliestDate(
        db,
        cashIds,
        accounts.map((item) => item.id),
      );
  const range = resolveHistoryRange(from, to, earliest);
  const days = eachUtcDateInclusive(range.from, range.to);
  const sources = await loadSources(db, accounts, range, userCurrency, priceProvider);

  const perAccount = topLevel.map((item) => ({
    account: item,
    values: seriesForAccount(item, sources, days),
  }));

  return days.map((date, index) => {
    const total = perAccount.reduce((sum, item) => {
      const converted = convertAmount(
        signedBalance(item.account.type, item.values[index] ?? 0),
        item.account.currency,
        userCurrency,
        date,
        sources.rates,
      );
      return sum + converted;
    }, 0);
    return { date, balance: total.toFixed(4) };
  });
}

/** Prices go back further than anyone's transactions, so "all" needs an end for those. */
function pricedSince(accounts: HistoryAccount[]): string {
  return addUtcDays(todayUtcDate(), accounts.some(isPricedHolding) ? -MAX_HISTORY_DAYS : 0);
}

function earlierOf(left: string | undefined, right: string): string {
  return left && left < right ? left : right;
}

function seriesForAccount(target: HistoryAccount, sources: Sources, days: string[]): number[] {
  const anchors = anchorsOf(target, sources);
  const children = sources.accounts.filter((item) => item.parent === target.id);

  if (target.subtype === AccountSubtypeEnum.brokerage && children.length) {
    const childSeries = children.map((child) => seriesForAccount(child, sources, days));
    // Written down for the account as a whole it also counts what has been sold since.
    const written = sources.anchors.get(target.id)?.length ? anchors : [];
    return days.map((date, index) => {
      const known = written[countUntil(written, date) - 1];
      // Between two of those days the holdings say more, unless some were sold and are gone.
      if (known && (known.date === date || target.institution_connection_id != null)) {
        return known.value;
      }
      return children.reduce((sum, child, childIndex) => {
        const value = childSeries[childIndex]?.[index] ?? 0;
        return sum + convertAmount(value, child.currency, target.currency, date, sources.rates);
      }, 0);
    });
  }

  if (isPricedHolding(target)) return pricedHoldingSeries(target, anchors, sources, days);
  if (CASH_SUBTYPES.includes(target.subtype)) {
    return cashBalancesOnDays(anchors, sources.transactions.get(target.id) ?? [], days);
  }
  // Worth the same until someone said otherwise.
  return days.map((day) => (anchors[countUntil(anchors, day) - 1] ?? anchors[0]!).value);
}

/** The days that are written down, with today as it is right now. */
function anchorsOf(target: HistoryAccount, sources: Sources): Anchor[] {
  const today = todayUtcDate();
  const before = (sources.anchors.get(target.id) ?? []).filter((item) => item.date < today);
  return [
    ...before,
    { date: today, value: Number(target.value), units: target.units ? Number(target.units) : null },
  ];
}

function pricedHoldingSeries(
  target: HistoryAccount,
  anchors: Anchor[],
  { prices, rates, trades }: Sources,
  days: string[],
): number[] {
  const series = prices.get(target.ticker!.trim().toUpperCase());
  const all = trades.get(target.id) ?? [];
  // A split isn't a trade, so a bank's trades can be about another number of shares.
  const traded = all.reduce((sum, item) => sum + item.units, 0);
  const fits = Math.abs(traded - Number(target.units)) < 1e-6 * Math.max(1, Number(target.units));
  const own = target.institution_connection_id == null || fits ? all : [];
  const counted = anchors.filter((item) => item.units != null);

  const unitsOn = (day: string): number => {
    if (own.length) {
      const later = own.reduce((sum, item) => (item.date > day ? sum + item.units : sum), 0);
      return Math.max(0, Number(target.units) - later);
    }
    return (counted[countUntil(counted, day) - 1] ?? counted[0])?.units ?? Number(target.units);
  };

  return days.map((day) => {
    const nearest = anchors[countUntil(anchors, day) - 1];
    if (nearest?.date === day) return nearest.value;
    const price = series?.prices.get(day);
    if (series && price != null) {
      return convertAmount(unitsOn(day) * price, series.currency, target.currency, day, rates);
    }
    return unitsOn(day) === 0 ? 0 : (nearest ?? anchors[0]!).value;
  });
}

function isPricedHolding(target: HistoryAccount): boolean {
  return (
    (target.subtype === AccountSubtypeEnum.stock ||
      target.subtype === AccountSubtypeEnum.crypto ||
      target.subtype === AccountSubtypeEnum.property) &&
    !!target.ticker?.trim() &&
    target.units != null
  );
}

async function loadUserAccounts(db: Database, userId: string): Promise<HistoryAccount[]> {
  return db
    .select({
      id: account.id,
      type: account.type,
      subtype: account.subtype,
      value: account.value,
      currency: account.currency,
      ticker: account.ticker,
      units: account.units,
      parent: account.parent,
      institution_connection_id: account.institution_connection_id,
    })
    .from(account)
    .where(eq(account.user_id, userId));
}

/** The first day there is anything to say about. */
async function loadEarliestDate(
  db: Database,
  cashIds: number[],
  accountIds: number[],
): Promise<string | undefined> {
  const [payments, written] = await Promise.all([
    cashIds.length
      ? db
          .select({ date: min(transaction.timestamp) })
          .from(transaction)
          .where(inArray(transaction.account_id, cashIds))
      : [],
    db
      .select({ date: min(accountBalance.date) })
      .from(accountBalance)
      .where(inArray(accountBalance.account_id, accountIds)),
  ]);
  const dates = [payments[0]?.date && utcDateKey(payments[0].date), written[0]?.date];
  return dates.filter((date): date is string => !!date).toSorted()[0];
}

async function loadSources(
  db: Database,
  accounts: HistoryAccount[],
  range: { from: string; to: string },
  extraCurrency: string | undefined,
  priceProvider: PriceProvider | undefined,
): Promise<Sources> {
  const [anchors, trades, rates, prices] = await Promise.all([
    loadAnchors(
      db,
      accounts.map((item) => item.id),
      range.from,
    ),
    loadTrades(
      db,
      accounts.filter(isPricedHolding).map((item) => item.id),
    ),
    loadRates(db, currenciesForAccounts(accounts, extraCurrency), range.from, range.to),
    loadPrices(accounts, range.from, range.to, priceProvider),
  ]);
  // Counting on from a day before the range needs the payments since that day too.
  const since = [...anchors.values()].reduce(
    (first, [anchor]) => earlierOf(anchor?.date, first),
    range.from,
  );
  const transactions = await loadTransactions(db, cashAccountIds(accounts), since);
  return { accounts, transactions, anchors, trades, rates, prices };
}

/** Everything written down from a day on, and the last thing before it. */
async function loadAnchors(
  db: Database,
  accountIds: number[],
  from: string,
): Promise<Map<number, Anchor[]>> {
  const rows = await db
    .select()
    .from(accountBalance)
    .where(
      and(
        inArray(accountBalance.account_id, accountIds),
        gte(
          accountBalance.date,
          sql`coalesce((
            select max(earlier.date) from ${accountBalance} earlier
            where earlier.account_id = ${accountBalance.account_id} and earlier.date <= ${from}
          ), ${from}::date)`,
        ),
      ),
    )
    .orderBy(accountBalance.date);
  return grouped(
    rows,
    (row) => row.account_id,
    (row) => ({
      date: row.date,
      value: Number(row.value),
      units: row.units == null ? null : Number(row.units),
    }),
  );
}

async function loadTrades(db: Database, holdingIds: number[]) {
  if (!holdingIds.length) return new Map<number, HistoryTrade[]>();
  const rows = await db.select().from(trade).where(inArray(trade.holding_id, holdingIds));
  return grouped(
    rows,
    (row) => row.holding_id!,
    (row) => ({
      holding_id: row.holding_id,
      date: utcDateKey(row.traded_at),
      units: Number(row.units),
    }),
  );
}

async function loadTransactions(
  db: Database,
  accountIds: number[],
  from: string,
): Promise<Map<number, { amount: number; date: string }[]>> {
  if (!accountIds.length) return new Map();
  const day = sql<string>`to_char(${transaction.timestamp} at time zone 'UTC', 'YYYY-MM-DD')`;
  const rows = await db
    .select({ account_id: transaction.account_id, date: day, amount: sumOf(transaction.amount) })
    .from(transaction)
    .where(
      and(
        inArray(transaction.account_id, accountIds),
        gte(transaction.timestamp, parseUtcDate(from)),
      ),
    )
    .groupBy(transaction.account_id, sql`2`);
  return grouped(
    rows,
    (row) => row.account_id,
    (row) => ({
      date: row.date,
      amount: Number(row.amount),
    }),
  );
}

function grouped<T, R>(rows: T[], keyOf: (row: T) => number, map: (row: T) => R): Map<number, R[]> {
  const result = new Map<number, R[]>();
  for (const row of rows) {
    const list = result.get(keyOf(row));
    if (list) list.push(map(row));
    else result.set(keyOf(row), [map(row)]);
  }
  return result;
}

export async function loadRates(
  db: Database,
  currencies: string[],
  from: string,
  to: string,
): Promise<RateRow[]> {
  const codes = [...new Set(currencies.filter(Boolean))];
  if (!codes.length) return [];

  const rows = await db
    .select({
      currency_code: rate.currency_code,
      date: rate.date,
      rate: rate.rate,
    })
    .from(rate)
    .where(
      and(
        inArray(rate.currency_code, codes),
        gte(rate.date, addUtcDays(from, -RATE_LOOKBACK_DAYS)),
        lte(rate.date, to),
      ),
    );

  return rows.map((row) => ({
    currency_code: row.currency_code,
    date: row.date,
    rate: Number(row.rate),
  }));
}

function accountSubtree(target: HistoryAccount, accounts: HistoryAccount[]): HistoryAccount[] {
  return [target, ...accounts.filter((item) => item.parent === target.id)];
}

function cashAccountIds(accounts: HistoryAccount[]): number[] {
  return accounts.filter((item) => CASH_SUBTYPES.includes(item.subtype)).map((item) => item.id);
}

function currenciesForAccounts(accounts: HistoryAccount[], extra?: string): string[] {
  return [
    ...new Set(
      [...accounts.map((item) => item.currency), extra, "EUR", "USD", "GBP"].filter(
        (item): item is string => !!item,
      ),
    ),
  ];
}

async function loadPrices(
  accounts: HistoryAccount[],
  from: string,
  to: string,
  priceProvider?: PriceProvider,
): Promise<Map<string, DailyAverageSeries>> {
  const tickers = [
    ...new Set(
      accounts
        .filter(isPricedHolding)
        .map((item) => item.ticker!.trim().toUpperCase())
        .filter(Boolean),
    ),
  ];
  if (!tickers.length) return new Map();

  const provider = priceProvider ?? createPriceProvider();
  const entries = await Promise.all(
    tickers.map(async (ticker) => {
      const series = await provider(ticker, from, to);
      return series ? ([ticker, series] as const) : null;
    }),
  );

  return new Map(
    entries.filter((item): item is readonly [string, DailyAverageSeries] => item != null),
  );
}

function rateOnDate(currency: string, date: string, rates: RateRow[]): number {
  return nearestRate(currency, date, rates) ?? 1;
}

function nearestRate(currency: string, date: string, rates: RateRow[]): number | undefined {
  const series = ratesByCurrency(rates).get(currency);
  if (!series?.length) return undefined;

  let low = 0;
  let high = series.length - 1;
  let found: RateRow | undefined;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const row = series[mid]!;
    if (row.date <= date) {
      found = row;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found?.rate ?? series[0]?.rate;
}

function ratesByCurrency(rates: RateRow[]): Map<string, RateRow[]> {
  const cached = rateIndexCache.get(rates);
  if (cached) return cached;

  const index = new Map<string, RateRow[]>();
  for (const row of rates) {
    const list = index.get(row.currency_code);
    if (list) list.push(row);
    else index.set(row.currency_code, [row]);
  }
  for (const list of index.values()) {
    list.sort((left, right) => left.date.localeCompare(right.date));
  }
  rateIndexCache.set(rates, index);
  return index;
}
