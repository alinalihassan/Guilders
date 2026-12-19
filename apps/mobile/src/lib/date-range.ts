/** Calendar days as YYYY-MM-DD, the way the API wants them. */
export type Day = string;
export type DateRange = { from: Day; to: Day };

export type RangePreset =
  | "this-month"
  | "last-month"
  | "3-months"
  | "12-months"
  | "this-year"
  | "last-year";

export const RANGE_PRESETS: { value: RangePreset; label: string }[] = [
  { value: "this-month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "3-months", label: "Last 3 months" },
  { value: "12-months", label: "Last 12 months" },
  { value: "this-year", label: "This year" },
  { value: "last-year", label: "Last year" },
];

export function toDay(date: Date): Day {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Noon local time, so the day never slips when it is formatted. */
export function fromDay(day: Day): Date {
  return new Date(`${day.slice(0, 10)}T12:00:00`);
}

export function today(): Day {
  return toDay(new Date());
}

export function monthRange(month: string): DateRange {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return { from: `${month.slice(0, 7)}-01`, to: toDay(new Date(year, number, 0, 12)) };
}

/** The month `count` months later, or earlier when negative, as YYYY-MM. */
export function addMonths(month: string, count: number): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return toDay(new Date(year, number - 1 + count, 1, 12)).slice(0, 7);
}

/** A month until today when it is still going, so it compares with as many days before. */
export function monthSoFar(month: string, now = new Date()): DateRange {
  const range = monthRange(month);
  return toDay(now).startsWith(month) ? { ...range, to: toDay(now) } : range;
}

/** The month a range covers, as YYYY-MM. The month that is still going runs until today. */
export function monthOf(range: Partial<DateRange>, now = new Date()): string | undefined {
  if (!range.from || !range.to) return undefined;
  const month = range.from.slice(0, 7);
  const whole = monthRange(month);
  const isSoFar = range.to === toDay(now) && range.to.startsWith(month);
  return range.from === whole.from && (range.to === whole.to || isSoFar) ? month : undefined;
}

export function presetRange(preset: RangePreset, now = new Date()): DateRange {
  const year = now.getFullYear();
  const month = now.getMonth();
  const to = toDay(now);
  switch (preset) {
    case "this-month":
      return { from: toDay(new Date(year, month, 1, 12)), to };
    case "last-month":
      return {
        from: toDay(new Date(year, month - 1, 1, 12)),
        to: toDay(new Date(year, month, 0, 12)),
      };
    case "3-months":
      return { from: toDay(new Date(year, month - 2, 1, 12)), to };
    case "12-months":
      return { from: toDay(new Date(year, month - 11, 1, 12)), to };
    case "this-year":
      return { from: `${year}-01-01`, to };
    case "last-year":
      return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
  }
}

/** "Fri 25 Dec". The year is only there when the day is far enough away to need it. */
export function formatDay(
  day: Day,
  options?: { year?: boolean; weekday?: boolean },
  now = new Date(),
): string {
  const date = fromDay(day);
  const isNear = Math.abs(date.getTime() - now.getTime()) < 183 * 24 * 60 * 60 * 1000;
  const showYear = options?.year ?? (date.getFullYear() !== now.getFullYear() && !isNear);
  return date
    .toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      ...(showYear ? { year: "numeric" } : {}),
      ...(options?.weekday ? { weekday: "short" } : {}),
    })
    .replace(",", "");
}

export function formatMonth(month: string, style: "long" | "short" = "long"): string {
  const date = fromDay(`${month.slice(0, 7)}-01`);
  const showYear = date.getFullYear() !== new Date().getFullYear();
  return date.toLocaleDateString("en-GB", {
    month: style,
    ...(style === "long" && showYear ? { year: "numeric" } : {}),
  });
}

/** "Mar 2021 – Jun 2023", or one month when both are in it. */
export function formatMonthSpan(from: string | null, to: string | null): string {
  const label = (day: string) =>
    fromDay(day).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
  const ends = [from, to].filter((day) => day != null).map(label);
  return [...new Set(ends)].join(" – ");
}

export function rangeLabel(range: Partial<DateRange>, now = new Date()): string {
  if (!range.from && !range.to) return "All time";
  if (!range.from) return `Until ${formatDay(range.to!)}`;
  if (!range.to) return `Since ${formatDay(range.from)}`;
  const preset = RANGE_PRESETS.find(({ value }) => {
    const candidate = presetRange(value, now);
    return candidate.from === range.from && candidate.to === range.to;
  });
  if (preset) return preset.label;
  const month = monthOf(range, now);
  if (month) return month === toDay(now).slice(0, 7) ? "This month" : formatMonth(month);
  return `${formatDay(range.from)} – ${formatDay(range.to)}`;
}
