import type { Recurring } from "@guilders/api/types";

import { type Day, fromDay, toDay, today } from "./date-range";

const RENEWS_SOON_DAYS = 31;

export const CADENCE_LABEL: Record<Recurring["cadence"], string> = {
  weekly: "Every week",
  monthly: "Every month",
  quarterly: "Every 3 months",
  yearly: "Every year",
};

function step(day: Day, cadence: Recurring["cadence"], times: number): Day {
  const date = fromDay(day);
  if (cadence === "weekly") {
    date.setDate(date.getDate() + 7 * times);
    return toDay(date);
  }
  const months = { monthly: 1, quarterly: 3, yearly: 12 }[cadence] * times;
  const wanted = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(wanted, lastDay));
  return toDay(date);
}

/** The days in a month (YYYY-MM) a payment is expected on, counting from the next one. */
export function expectedDays(item: Pick<Recurring, "next_date" | "cadence">, month: string): Day[] {
  const days: Day[] = [];
  for (let i = 0; i < 520; i += 1) {
    const day = step(item.next_date, item.cadence, i);
    if (day.slice(0, 7) > month) break;
    if (day.slice(0, 7) === month) days.push(day);
  }
  return days;
}

export type Occurrence = { day: Day; amount: number; paid: boolean };

/** What was paid in a month (YYYY-MM) and what is still expected in it. */
export function occurrencesIn(item: Recurring, month: string): Occurrence[] {
  const paid = item.history
    .filter((payment) => payment.date.startsWith(month))
    .map(({ date, amount }) => ({ day: date, amount, paid: true }));
  const expected = expectedDays(item, month).map((day) => ({
    day,
    amount: item.last_amount,
    paid: false,
  }));
  return [...paid, ...expected];
}

/** Income that should still arrive this month, in the user's currency. */
export function expectedIncome(
  items: Pick<
    Recurring,
    "next_date" | "cadence" | "last_amount" | "monthly_amount" | "monthly_converted"
  >[],
  now = today(),
): { amount: number; days: Day[] } {
  const coming = items
    .filter((item) => item.last_amount > 0 && item.monthly_amount)
    .flatMap((item) =>
      expectedDays(item, now.slice(0, 7))
        .filter((day) => day >= now)
        // The monthly figure comes in both currencies, which gives the rate.
        .map((day) => ({
          day,
          amount: (item.last_amount * item.monthly_converted) / item.monthly_amount,
        })),
    );
  return {
    amount: coming.reduce((sum, item) => sum + item.amount, 0),
    days: [...new Set(coming.map((item) => item.day))].toSorted(),
  };
}

/** The latest amount against the usual one, when they differ enough to mention. */
export function priceChange(
  item: Pick<Recurring, "amount" | "last_amount">,
): { difference: number } | null {
  const difference = item.last_amount - item.amount;
  const enough = Math.abs(difference) > Math.abs(item.amount) * 0.05 + 0.2;
  return enough ? { difference } : null;
}

/** Yearly bills that are about to renew, which is when there's still time to cancel. */
export function renewingSoon<T extends Pick<Recurring, "cadence" | "last_amount" | "next_date">>(
  items: T[],
  now = today(),
): T[] {
  const limit = fromDay(now);
  limit.setDate(limit.getDate() + RENEWS_SOON_DAYS);
  return items
    .filter(
      (item) =>
        item.cadence === "yearly" &&
        item.last_amount < 0 &&
        item.next_date >= now &&
        item.next_date <= toDay(limit),
    )
    .toSorted((a, b) => a.next_date.localeCompare(b.next_date));
}

export function daysUntil(day: Day, now = today()): string {
  const days = Math.round((fromDay(day).getTime() - fromDay(now).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  if (days > 60) return `in ${Math.round(days / 30.4)} months`;
  return `in ${days} days`;
}
