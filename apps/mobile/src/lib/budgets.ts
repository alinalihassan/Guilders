import { type Day, monthRange, today } from "./date-range";

/** What is usually spent, rounded up to an amount someone would pick themselves. */
export function suggestBudget(usual: number): number {
  const step = usual < 100 ? 5 : usual < 500 ? 10 : usual < 2000 ? 25 : 100;
  // A cent over a round number shouldn't add a whole step.
  return Math.max(step, Math.ceil((usual - step / 10) / step) * step);
}

/** Where a month (YYYY-MM) is: the part that is over, and the days left with today included. */
export function monthProgress(month: string, now: Day = today()) {
  const { from, to } = monthRange(month);
  if (now > to) return { gone: 1, daysLeft: 0 };
  const length = Number(to.slice(8));
  if (now < from) return { gone: 0, daysLeft: length };
  const day = Number(now.slice(8));
  return { gone: day / length, daysLeft: length - day + 1 };
}

/** How one budget, or all of them, stands. Bills still to come are already spoken for. */
export function budgetState({
  budget,
  spent,
  upcoming,
}: {
  budget: number;
  spent: number;
  upcoming: number;
}) {
  const left = budget - spent;
  const free = left - upcoming;
  return { left, free, status: left < 0 ? "over" : free < 0 ? "short" : "fine" } as const;
}
