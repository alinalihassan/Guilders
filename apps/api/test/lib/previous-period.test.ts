import { describe, expect, it } from "vitest";

import { previousPeriod } from "../../src/lib/calendar-dates";

describe("previousPeriod", () => {
  it.each([
    ["a whole month", "2026-11-01", "2026-11-30", "2026-10-01", "2026-10-31"],
    ["a month so far", "2026-12-01", "2026-12-18", "2026-11-01", "2026-11-18"],
    ["a shorter previous month", "2026-03-01", "2026-03-30", "2026-02-01", "2026-02-28"],
    ["three months so far", "2026-10-01", "2026-12-18", "2026-07-01", "2026-09-18"],
    ["a year", "2026-01-01", "2026-12-31", "2025-01-01", "2025-12-31"],
    ["an arbitrary week", "2026-11-09", "2026-11-15", "2026-11-02", "2026-11-08"],
  ])("compares %s", (_name, from, to, previousFrom, previousTo) => {
    expect(previousPeriod(from, to)).toEqual({ from: previousFrom, to: previousTo });
  });
});
