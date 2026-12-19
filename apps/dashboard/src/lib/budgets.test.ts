import { describe, expect, it } from "vitest";

import { budgetState, monthProgress, suggestBudget } from "./budgets";

describe("suggestBudget", () => {
  it("rounds up to an amount someone would pick", () => {
    expect(
      [0.4, 12.2, 79.05, 210.86, 450.58, 1295, 2345].map((usual) => suggestBudget(usual)),
    ).toEqual([5, 15, 80, 210, 450, 1300, 2400]);
  });
});

describe("monthProgress", () => {
  it("counts today as a day that is left", () => {
    expect(monthProgress("2026-12", "2026-12-31")).toEqual({ gone: 1, daysLeft: 1 });
    expect(monthProgress("2026-06", "2026-06-15")).toEqual({ gone: 0.5, daysLeft: 16 });
  });

  it("knows months that are over or still to come", () => {
    expect(monthProgress("2026-11", "2026-12-19")).toEqual({ gone: 1, daysLeft: 0 });
    expect(monthProgress("2027-02", "2026-12-19")).toEqual({ gone: 0, daysLeft: 28 });
  });
});

describe("budgetState", () => {
  it("warns before a bill takes it over the limit", () => {
    expect(budgetState({ budget: 100, spent: 60, upcoming: 10 }).status).toBe("fine");
    expect(budgetState({ budget: 100, spent: 60, upcoming: 50 })).toEqual({
      left: 40,
      free: -10,
      status: "short",
    });
    expect(budgetState({ budget: 100, spent: 120, upcoming: 0 }).status).toBe("over");
  });
});
