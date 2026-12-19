export type Cadence = "weekly" | "monthly" | "quarterly" | "yearly";

export type RecurringInput = {
  merchantId: number;
  amount: number;
  currency: string;
  categoryId: number | null;
  /** yyyy-mm-dd */
  date: string;
};

export type RecurringPayment = {
  key: string;
  merchant_id: number;
  category_id: number | null;
  currency: string;
  cadence: Cadence;
  /** Typical amount, negative for payments and positive for income. */
  amount: number;
  last_amount: number;
  /** The same amount spread over a month, for adding different cadences together. */
  monthly_amount: number;
  occurrences: number;
  last_date: string;
  next_date: string;
  /** The latest payments, oldest first. */
  history: { date: string; amount: number }[];
};

const DAY = 86_400_000;
const HISTORY = 24;
/** Fewer payments with changing prices look monthly by chance. */
const DRIFT_MIN = 6;
const CADENCES: { cadence: Cadence; days: number; slack: number; min: number; perMonth: number }[] =
  [
    { cadence: "weekly", days: 7, slack: 1, min: 5, perMonth: 52 / 12 },
    { cadence: "monthly", days: 30.4, slack: 5, min: 3, perMonth: 1 },
    { cadence: "quarterly", days: 91, slack: 9, min: 3, perMonth: 1 / 3 },
    { cadence: "yearly", days: 365, slack: 8, min: 2, perMonth: 1 / 12 },
  ];

/**
 * Finds payments that repeat on a schedule. A merchant is tested as a whole first, which suits
 * bills whose amount varies; if that has no rhythm, each price is tested on its own, which
 * separates several subscriptions billed by one company.
 */
export function detectRecurring(rows: RecurringInput[], today: string): RecurringPayment[] {
  if (!rows.length) return [];
  // Judge what's still active against the newest data, which may be older than today.
  const asOf = rows.reduce((latest, row) => (row.date > latest ? row.date : latest), "");

  const groups = new Map<string, RecurringInput[]>();
  for (const row of rows) {
    const key = `${row.merchantId}:${row.amount < 0 ? "out" : "in"}:${row.currency}`;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }

  const found: RecurringPayment[] = [];
  for (const [key, group] of groups) {
    const whole = schedule(key, group, asOf, today);
    if (whole) {
      found.push(whole);
      continue;
    }
    // A bill whose price creeps up over the years, next to another one from the same company.
    const rest: RecurringInput[] = [];
    for (const cluster of clusterByDrift(group)) {
      const match =
        cluster.length >= DRIFT_MIN ? schedule(keyOf(key, cluster), cluster, asOf, today) : null;
      if (match?.cadence === "monthly") found.push(match);
      else rest.push(...cluster);
    }
    for (const cluster of clusterByAmount(rest)) {
      if (!hasFixedPrice(cluster)) continue;
      const match = schedule(keyOf(key, cluster), cluster, asOf, today);
      // Among many payments to one merchant, two alike a year apart are chance, not a plan.
      if (match && (match.cadence !== "yearly" || match.occurrences > 2)) found.push(match);
    }
  }
  return found.toSorted((a, b) => a.next_date.localeCompare(b.next_date));
}

function keyOf(key: string, cluster: RecurringInput[]): string {
  return `${key}:${Math.round(Math.abs(median(cluster.map((row) => row.amount))))}`;
}

function schedule(
  key: string,
  group: RecurringInput[],
  asOf: string,
  today: string,
): RecurringPayment | null {
  const sorted = group.toSorted((a, b) => a.date.localeCompare(b.date));
  const dates = [...new Set(sorted.map((row) => row.date))];
  if (dates.length < 2) return null;
  const gaps = dates.slice(1).map((date, i) => (toTime(date) - toTime(dates[i]!)) / DAY);

  const typicalGap = median(gaps);
  const match = CADENCES.find((item) => Math.abs(typicalGap - item.days) <= item.slack);
  if (!match || dates.length < match.min) return null;

  const onTime = gaps.filter((gap) => Math.abs(gap - match.days) <= match.slack).length;
  if (onTime / gaps.length < 0.7) return null;

  const typical = median(sorted.map((row) => row.amount));
  // Two similar payments a year apart could be chance, so ask for the same price.
  if (match.cadence === "yearly") {
    if (sorted.some((row) => Math.abs(row.amount - typical) > Math.abs(typical) * 0.1)) return null;
  }

  const last = sorted.at(-1)!;
  if ((toTime(asOf) - toTime(last.date)) / DAY > match.days * 1.6) return null;

  return {
    key,
    merchant_id: last.merchantId,
    category_id: last.categoryId,
    currency: last.currency,
    cadence: match.cadence,
    amount: typical,
    last_amount: last.amount,
    monthly_amount: typical * match.perMonth,
    occurrences: sorted.length,
    last_date: last.date,
    next_date: nextDate(last.date, match.cadence, today),
    history: sorted.slice(-HISTORY).map(({ date, amount }) => ({ date, amount })),
  };
}

/** Subscriptions charge the same amount; groceries only come close to it by chance. */
function hasFixedPrice(cluster: RecurringInput[]): boolean {
  const counts = new Map<number, number>();
  for (const row of cluster) counts.set(row.amount, (counts.get(row.amount) ?? 0) + 1);
  return Math.max(...counts.values()) * 2 >= cluster.length;
}

/** Groups payments whose amounts are within 5% of each other. */
function clusterByAmount(group: RecurringInput[]): RecurringInput[][] {
  const sorted = group.toSorted((a, b) => Math.abs(a.amount) - Math.abs(b.amount));
  const clusters: RecurringInput[][] = [];
  for (const row of sorted) {
    const current = clusters.at(-1);
    const start = current?.[0];
    if (current && start && Math.abs(row.amount) <= Math.abs(start.amount) * 1.05) {
      current.push(row);
    } else {
      clusters.push([row]);
    }
  }
  return clusters;
}

/** Groups payments that each differ little from the next, and together no more than a quarter. */
function clusterByDrift(group: RecurringInput[]): RecurringInput[][] {
  const sorted = group.toSorted((a, b) => Math.abs(a.amount) - Math.abs(b.amount));
  const clusters: RecurringInput[][] = [];
  for (const row of sorted) {
    const current = clusters.at(-1);
    const size = Math.abs(row.amount);
    if (
      current &&
      size <= Math.abs(current.at(-1)!.amount) * 1.1 &&
      size <= Math.abs(current[0]!.amount) * 1.25
    ) {
      current.push(row);
    } else {
      clusters.push([row]);
    }
  }
  return clusters;
}

export function nextDate(last: string, cadence: Cadence, today: string): string {
  for (let step = 1; ; step += 1) {
    const next = addCadence(last, cadence, step);
    if (next >= today) return next;
  }
}

function addCadence(date: string, cadence: Cadence, steps: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  if (cadence === "weekly") {
    return new Date(toTime(date) + steps * 7 * DAY).toISOString().slice(0, 10);
  }
  const months = steps * (cadence === "monthly" ? 1 : cadence === "quarterly" ? 3 : 12);
  // The 31st becomes the last day of shorter months.
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay)))
    .toISOString()
    .slice(0, 10);
}

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function toTime(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}
