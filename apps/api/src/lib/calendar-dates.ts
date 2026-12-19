const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function todayUtcDate(): string {
  return utcDateKey(new Date());
}

export function utcDateKey(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function parseUtcDate(value: string): Date {
  const match = value.trim().match(DATE_ONLY);
  if (!match) throw new Error(`Invalid date: ${value}`);
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

export function addUtcDays(value: string, days: number): string {
  const date = parseUtcDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return utcDateKey(date);
}

export function eachUtcDateInclusive(from: string, to: string): string[] {
  if (from > to) return [];
  const dates: string[] = [];
  for (let cursor = from; cursor <= to; cursor = addUtcDays(cursor, 1)) {
    dates.push(cursor);
  }
  return dates;
}

export function daysBetweenUtc(from: string, to: string): number {
  return Math.round((parseUtcDate(to).getTime() - parseUtcDate(from).getTime()) / 86_400_000);
}

function addUtcMonths(value: string, months: number): string {
  const date = parseUtcDate(value);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return utcDateKey(date);
}

/**
 * The period to compare a range with. Ranges that start on the 1st are compared month for month
 * (November with October, 1–18 December with 1–18 November) so monthly rent or salary lands in
 * both; anything else is compared with the same number of days before it.
 */
export function previousPeriod(from: string, to: string): { from: string; to: string } {
  if (!from.endsWith("-01")) {
    const length = daysBetweenUtc(from, to) + 1;
    return { from: addUtcDays(from, -length), to: addUtcDays(from, -1) };
  }
  const start = parseUtcDate(from);
  const end = parseUtcDate(to);
  const months =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    end.getUTCMonth() -
    start.getUTCMonth() +
    1;
  const endsMonth = addUtcDays(to, 1).endsWith("-01");
  return {
    from: addUtcMonths(from, -months),
    to: endsMonth ? addUtcDays(from, -1) : addUtcMonths(to, -months),
  };
}

/** The furthest day it already is somewhere. East of Greenwich the new day starts earlier. */
export function latestDay(): string {
  return addUtcDays(todayUtcDate(), 1);
}
