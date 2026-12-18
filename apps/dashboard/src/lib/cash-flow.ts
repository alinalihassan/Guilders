import type { CashFlow } from "@guilders/api/types";

import { toDay } from "./date-range";

type Months = CashFlow["months"];

/** Leaves out the empty months before the first transaction, but keeps enough for a chart. */
export function monthsWithData(months: Months): Months {
  const first = months.findIndex((item) => item.income !== 0 || item.spending !== 0);
  return months.slice(Math.max(0, Math.min(first, months.length - 3)));
}

/** What an ordinary month comes to: the average of the finished ones since the first with data. */
export function averageMonth(
  months: Months,
  value: (month: Months[number]) => number,
  now = new Date(),
): number | null {
  const current = toDay(now).slice(0, 7);
  const first = months.findIndex((item) => value(item) !== 0);
  const full = first < 0 ? [] : months.slice(first).filter((item) => item.month < current);
  return full.length < 2 ? null : full.reduce((sum, item) => sum + value(item), 0) / full.length;
}

/** In how many finished months more went out than came in. This month can still turn around. */
export function overspentMonths(months: Months, now = new Date()) {
  const current = toDay(now).slice(0, 7);
  const full = months.filter(
    (item) => item.month < current && (item.income !== 0 || item.spending !== 0),
  );
  return { over: full.filter((item) => item.spending > item.income).length, of: full.length };
}
