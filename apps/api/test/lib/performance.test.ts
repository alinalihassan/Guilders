import { describe, expect, it } from "vitest";

import { annualReturn } from "../../src/lib/performance";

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
