import { describe, expect, it } from "vitest";

import { expectedIncome } from "./recurring";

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
