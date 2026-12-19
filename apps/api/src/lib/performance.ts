import { and, eq, like, or, sql, sum } from "drizzle-orm";

import { type Account, account } from "../db/schema/accounts";
import { type Trade, trade } from "../db/schema/trades";
import { transaction } from "../db/schema/transactions";
import { getAccount } from "./accounts";
import { convertAmount, loadRates } from "./balance-history";
import { addUtcDays, daysBetweenUtc, todayUtcDate, utcDateKey } from "./calendar-dates";
import type { Database } from "./db";

export type Position = {
  /** Empty once the holding is gone. */
  account_id: number | null;
  symbol: string;
  name: string;
  image: string | null;
  units: string;
  value: string;
  /** What was paid for what is left. Empty when the user never said. */
  cost: string | null;
  unrealized_gain: string | null;
  realized_gain: string;
  /** What was paid for everything ever bought. */
  bought: string;
  trades: number;
  first_trade: string | null;
  last_trade: string | null;
};

export type Performance = {
  currency: string;
  value: string;
  cost: string | null;
  /** What would be earned by selling everything today. */
  unrealized_gain: string | null;
  /** What was earned by selling. */
  realized_gain: string;
  dividends: string;
  fees: string;
  total_gain: string;
  /** Per year, counting when money went in and out. Empty without every trade, or under a year. */
  annual_return: number | null;
  positions: Position[];
  trades: number;
  /** What sales and dividends had brought in by each day, evenly spaced. */
  earned: { date: string; value: number }[];
};

export type CashFlow = { date: string; amount: number };

const DAY_MS = 24 * 60 * 60 * 1000;
const YEAR_DAYS = 365.25;
/** Enough for a line on a screen. */
const MAX_POINTS = 400;
/** Brokers round, so a total that is this close to what is owned is right. */
const UNITS_MARGIN = 1e-6;

/**
 * The yearly return that makes everything put in and taken out add up to nothing, which is how
 * funds report it. Null when it's under a year, or when there is no such return.
 */
export function annualReturn(flows: CashFlow[]): number | null {
  if (flows.length < 2) return null;
  const times = flows.map((flow) => Date.parse(flow.date));
  const start = Math.min(...times);
  const years = times.map((time) => (time - start) / DAY_MS / YEAR_DAYS);
  if (Math.max(...years) < 0.999) return null;
  if (!flows.some((flow) => flow.amount > 0) || !flows.some((flow) => flow.amount < 0)) return null;

  const valueAt = (rate: number) =>
    flows.reduce((total, flow, index) => total + flow.amount / (1 + rate) ** years[index]!, 0);
  let low = -0.9999;
  let high = 100;
  if (valueAt(low) * valueAt(high) > 0) return null;
  for (let step = 0; step < 100; step++) {
    const middle = (low + high) / 2;
    if (valueAt(low) * valueAt(middle) <= 0) high = middle;
    else low = middle;
  }
  return (low + high) / 2;
}

/** What an investment account, or one holding, has earned. */
export async function getPerformance(
  db: Database,
  userId: string,
  accountId: number,
): Promise<Performance> {
  const target = await getAccount(db, userId, accountId);
  const [children, trades, dividendRows] = await Promise.all([
    db.select().from(account).where(eq(account.parent, accountId)),
    db
      .select()
      .from(trade)
      .where(or(eq(trade.account_id, accountId), eq(trade.holding_id, accountId)))
      .orderBy(trade.traded_at),
    db
      .select({
        date: sql<string>`to_char(${transaction.timestamp} at time zone 'UTC', 'YYYY-MM-DD')`,
        currency: transaction.currency,
        amount: sum(transaction.amount),
      })
      .from(transaction)
      .where(
        and(
          eq(transaction.account_id, accountId),
          like(transaction.provider_transaction_id, "dividend:%"),
        ),
      )
      .groupBy(sql`1`, transaction.currency),
  ]);
  const holdings = (children.length ? children : [target]).filter((item) => item.units != null);

  const today = todayUtcDate();
  const currencies = [
    target.currency,
    ...[...holdings, ...trades, ...dividendRows].map((item) => item.currency),
  ];
  const first = [trades[0] && utcDateKey(trades[0].traded_at), ...dividendRows.map((r) => r.date)]
    .filter((date): date is string => !!date)
    .toSorted()[0];
  const isForeign = new Set(currencies).size > 1;
  const rates = isForeign ? await loadRates(db, currencies, first ?? today, today) : [];
  const convert = (amount: string | null, currency: string, date = today) =>
    convertAmount(Number(amount), currency, target.currency, date, rates);

  const positions = positionsOf(holdings, trades, convert);
  const total = (pick: (position: (typeof positions)[number]) => number | null) =>
    positions.reduce((all, position) => all + (pick(position) ?? 0), 0);

  const priced = positions.filter((position) => position.cost != null);
  const unrealized = priced.length
    ? priced.reduce((all, { value, cost }) => all + value - cost!, 0)
    : null;
  const realized = total((position) => position.realized);
  const dividends = dividendRows.reduce(
    (all, row) => all + convert(row.amount, row.currency, row.date),
    0,
  );
  const value = total((position) => position.value);

  const flows = [
    ...trades.map((item) => {
      const date = utcDateKey(item.traded_at);
      const amount = convert(item.amount, item.currency, date);
      return { date, amount: Number(item.units) > 0 ? -amount : amount };
    }),
    ...dividendRows.map((row) => ({
      date: row.date,
      amount: convert(row.amount, row.currency, row.date),
    })),
    { date: today, amount: value },
  ];
  const earnings = [
    ...trades.map((item) => {
      const date = utcDateKey(item.traded_at);
      return { date, amount: convert(item.realized_gain, item.currency, date) };
    }),
    ...dividendRows.map((row) => ({
      date: row.date,
      amount: convert(row.amount, row.currency, row.date),
    })),
  ];
  const isComplete = trades.length > 0 && positions.every((position) => position.isComplete);

  return {
    currency: target.currency,
    value: value.toFixed(4),
    cost: priced.length ? total((position) => position.cost).toFixed(4) : null,
    unrealized_gain: unrealized?.toFixed(4) ?? null,
    realized_gain: realized.toFixed(4),
    dividends: dividends.toFixed(4),
    fees: trades
      .reduce((all, item) => all + convert(item.fee, item.currency, utcDateKey(item.traded_at)), 0)
      .toFixed(4),
    total_gain: ((unrealized ?? 0) + realized + dividends).toFixed(4),
    annual_return: isComplete ? annualReturn(flows) : null,
    positions: positions.map((position) => ({
      account_id: position.account_id,
      symbol: position.symbol,
      name: position.name,
      image: position.image,
      units: position.units.toFixed(8),
      value: position.value.toFixed(4),
      cost: position.cost?.toFixed(4) ?? null,
      unrealized_gain: position.cost == null ? null : (position.value - position.cost).toFixed(4),
      realized_gain: position.realized.toFixed(4),
      bought: position.bought.toFixed(4),
      trades: position.trades,
      first_trade: position.first_trade,
      last_trade: position.last_trade,
    })),
    trades: trades.length,
    earned: runningTotal(earnings, today),
  };
}

/** What it came to by each day, from the first one until today. */
export function runningTotal(
  changes: CashFlow[],
  today: string,
): { date: string; value: number }[] {
  const sorted = changes.toSorted((a, b) => a.date.localeCompare(b.date));
  if (!sorted.length) return [];
  const days = Math.max(1, daysBetweenUtc(sorted[0]!.date, today));
  const step = Math.ceil(days / MAX_POINTS);
  const points: { date: string; value: number }[] = [];
  let total = 0;
  let next = 0;
  // Counted back from today, so the last point is always the latest.
  for (let steps = Math.floor(days / step); steps >= 0; steps--) {
    const date = steps ? addUtcDays(today, -steps * step) : today;
    while (next < sorted.length && sorted[next]!.date <= date) {
      total += sorted[next]!.amount;
      next += 1;
    }
    points.push({ date, value: Number(total.toFixed(4)) });
  }
  return points;
}

/** One for everything that is held, and one for everything that was sold completely. */
function positionsOf(
  holdings: Account[],
  trades: Trade[],
  convert: (amount: string | null, currency: string, date?: string) => number,
) {
  const held = new Set(holdings.map((item) => item.id));
  const perHolding = new Map<number, Trade[]>();
  const sold = new Map<string, Trade[]>();
  for (const item of trades) {
    const isHeld = item.holding_id != null && held.has(item.holding_id);
    const add = <K>(map: Map<K, Trade[]>, key: K) => {
      const list = map.get(key);
      if (list) list.push(item);
      else map.set(key, [item]);
    };
    if (isHeld) add(perHolding, item.holding_id!);
    else add(sold, item.symbol);
  }
  const realized = (list: Trade[]) =>
    list.reduce(
      (all, item) => all + convert(item.realized_gain, item.currency, utcDateKey(item.traded_at)),
      0,
    );
  const unitsIn = (list: Trade[]) => list.reduce((all, item) => all + Number(item.units), 0);
  const history = (list: Trade[]) => ({
    trades: list.length,
    first_trade: list[0] ? utcDateKey(list[0].traded_at) : null,
    last_trade: list.length ? utcDateKey(list.at(-1)!.traded_at) : null,
    bought: list
      .filter((item) => Number(item.units) > 0)
      .reduce(
        (all, item) => all + convert(item.amount, item.currency, utcDateKey(item.traded_at)),
        0,
      ),
  });

  return [
    ...holdings.map((item) => {
      const own = perHolding.get(item.id) ?? [];
      const units = Number(item.units);
      return {
        account_id: item.id as number | null,
        symbol: item.ticker ?? item.name,
        name: item.name,
        image: item.image,
        units,
        value: convert(item.value, item.currency),
        cost: item.cost == null ? null : convert(item.cost, item.currency),
        realized: realized(own),
        ...history(own),
        isComplete: Math.abs(unitsIn(own) - units) <= UNITS_MARGIN * Math.max(1, units),
      };
    }),
    ...[...sold.values()].map((list) => ({
      account_id: null,
      symbol: list[0]!.symbol,
      name: list.at(-1)!.name,
      image: list.findLast((item) => item.image)?.image ?? null,
      units: 0,
      value: 0,
      cost: null,
      realized: realized(list),
      ...history(list),
      isComplete: Math.abs(unitsIn(list)) <= UNITS_MARGIN,
    })),
  ];
}
