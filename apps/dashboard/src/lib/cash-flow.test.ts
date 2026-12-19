import { describe, expect, it } from "vitest";

import { averageMonth, monthsWithData, overspentMonths } from "./cash-flow";

const month = (name: string, income: number, spending: number) => ({
  month: name,
  income,
  spending,
});
const now = new Date("2026-12-18T12:00:00");

describe("months in a cash flow", () => {
  const months = [
    month("2026-07", 0, 0),
    month("2026-08", 0, 0),
    month("2026-09", 100, 150),
    month("2026-10", 0, 0),
    month("2026-11", 100, 50),
    month("2026-12", 0, 80),
  ];

  it("starts at the first month with a transaction and keeps gaps after it", () => {
    expect(monthsWithData(months).map((item) => item.month)).toEqual([
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
  });

  it("keeps three months when there is only one with data", () => {
    expect(monthsWithData([...months.slice(0, 2), month("2026-09", 1, 0)])).toHaveLength(3);
    expect(monthsWithData([month("2026-09", 1, 0)])).toHaveLength(1);
  });

  it("averages finished months since the first, quiet ones included", () => {
    expect(averageMonth(months, (item) => item.spending, now)).toBeCloseTo(200 / 3);
    expect(averageMonth(months.slice(0, 3), (item) => item.spending, now)).toBeNull();
  });

  it("doesn't count empty months or the one that is still going", () => {
    expect(overspentMonths(months, now)).toEqual({ over: 1, of: 2 });
  });
});
