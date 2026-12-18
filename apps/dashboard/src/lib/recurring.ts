import type { Recurring } from "@guilders/api/types";

import { type Day, fromDay, toDay } from "./date-range";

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
