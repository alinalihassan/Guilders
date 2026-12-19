import { describe, expect, it } from "vitest";

import { daysUntil, expectedIncome, renewingSoon } from "./recurring";

const salary = {
  next_date: "2026-12-25",
  cadence: "monthly",
  last_amount: 3650,
  monthly_amount: 3600,
  monthly_converted: 3600,
} as const;

describe("expectedIncome", () => {
  it("counts only income that still comes this month, in the user's currency", () => {
    const items = [
      salary,
      { ...salary, last_amount: -1240 },
      { ...salary, last_amount: 100, monthly_converted: 18_000 },
      { ...salary, next_date: "2027-01-02" },
    ];
    expect(expectedIncome(items, "2026-12-18")).toEqual({
      amount: 4150,
      days: ["2026-12-25"],
    });
  });

  it("leaves out what is late, and adds every week that is left", () => {
    expect(expectedIncome([salary], "2026-12-26")).toEqual({ amount: 0, days: [] });
    const weekly = {
      ...salary,
      next_date: "2026-12-11",
      cadence: "weekly",
      last_amount: 50,
    } as const;
    expect(expectedIncome([weekly], "2026-12-18")).toEqual({
      amount: 100,
      days: ["2026-12-18", "2026-12-25"],
    });
  });
});

describe("renewingSoon", () => {
  const bill = { cadence: "yearly", last_amount: -90, next_date: "2027-01-10" } as const;

  it("keeps yearly bills of the next month, soonest first", () => {
    const sooner = { ...bill, next_date: "2026-12-30" };
    const items = [
      bill,
      sooner,
      { ...bill, cadence: "monthly" as const },
      { ...bill, last_amount: 90 },
      { ...bill, next_date: "2027-01-20" },
    ];
    expect(renewingSoon(items, "2026-12-19")).toEqual([sooner, bill]);
  });

  it("counts far ones in months", () => {
    expect(daysUntil("2027-01-10", "2026-12-19")).toBe("in 22 days");
    expect(daysUntil("2027-10-08", "2026-12-19")).toBe("in 10 months");
  });
});
