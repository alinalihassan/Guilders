import { describe, expect, it } from "vitest";

import { annualReturn, runningTotal } from "../../src/lib/performance";

describe("yearly return", () => {
  it("finds the return that explains every payment", () => {
    const year = [
      { date: "2024-01-01", amount: -1000 },
      { date: "2025-12-31", amount: 1210 },
    ];
    expect(annualReturn(year)).toBeCloseTo(0.1, 3);
    // The same money, but half of it only for the second year.
    const later = [
      { date: "2024-01-01", amount: -500 },
      { date: "2024-12-31", amount: -500 },
      { date: "2025-12-31", amount: 1155 },
    ];
    expect(annualReturn(later)).toBeCloseTo(0.1, 2);
    expect(
      annualReturn([
        { date: "2024-01-01", amount: -1000 },
        { date: "2025-12-31", amount: 250 },
      ]),
    ).toBeCloseTo(-0.5, 2);
  });

  it("says nothing about less than a year or money that only went in", () => {
    expect(
      annualReturn([
        { date: "2025-01-01", amount: -100 },
        { date: "2025-06-01", amount: 120 },
      ]),
    ).toBeNull();
    expect(annualReturn([{ date: "2020-01-01", amount: -100 }])).toBeNull();
    expect(
      annualReturn([
        { date: "2020-01-01", amount: -100 },
        { date: "2025-06-01", amount: 0 },
      ]),
    ).toBeNull();
  });
});

describe("what was earned by each day", () => {
  it("adds up to today, with changes in any order", () => {
    const points = runningTotal(
      [
        { date: "2025-01-03", amount: -4 },
        { date: "2025-01-01", amount: 10 },
      ],
      "2025-01-04",
    );
    expect(points).toEqual([
      { date: "2025-01-01", value: 10 },
      { date: "2025-01-02", value: 10 },
      { date: "2025-01-03", value: 6 },
      { date: "2025-01-04", value: 6 },
    ]);
    expect(runningTotal([], "2025-01-04")).toEqual([]);
  });

  it("stays small over many years, and ends with everything", () => {
    const points = runningTotal(
      [
        { date: "2005-01-01", amount: 1 },
        { date: "2025-01-04", amount: 2 },
      ],
      "2025-01-04",
    );
    expect(points.length).toBeLessThanOrEqual(401);
    expect(points.at(-1)).toEqual({ date: "2025-01-04", value: 3 });
  });
});
