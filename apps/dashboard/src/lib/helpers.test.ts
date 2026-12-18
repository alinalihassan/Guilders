import { describe, expect, it } from "vitest";

import { addMonths, monthOf, monthRange, monthSoFar, presetRange, rangeLabel } from "./date-range";
import { formatMoney, formatPercent, maskedMoney } from "./money";
import { expectedDays } from "./recurring";

describe("money", () => {
  it("never shows minus zero", () => {
    expect(formatMoney(-0.001, "EUR")).not.toContain("-");
    expect(formatMoney(-0.4, "EUR", { cents: false })).not.toContain("-");
  });

  it("hides the amount but keeps the currency", () => {
    expect(maskedMoney("EUR")).toBe("€••••");
  });

  it("doesn't print a percentage of nothing", () => {
    expect(formatPercent(1 / 0)).toBe("");
    expect(formatPercent(-0.051)).toBe("5.1%");
  });
});

describe("date ranges", () => {
  it("covers a whole month, leap years included", () => {
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });

  it("names the presets and plain months", () => {
    const now = new Date(2026, 11, 18);
    const thisMonth = presetRange("this-month", now);
    expect(thisMonth.from).toBe("2026-12-01");
    expect(rangeLabel({}, now)).toBe("All time");
    expect(rangeLabel(monthRange("2025-03"), now)).toBe("March 2025");
    expect(rangeLabel(monthRange("2026-12"), now)).toBe("This month");
  });

  it("steps through months and knows when a range is one", () => {
    const now = new Date(2026, 11, 18);
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(monthOf({ from: "2026-12-01", to: "2026-12-18" }, now)).toBe("2026-12");
    expect(monthOf({ from: "2026-12-01", to: "2026-12-17" }, now)).toBeUndefined();
    expect(monthOf({ from: "2026-02-01", to: "2026-02-28" }, now)).toBe("2026-02");
    expect(monthSoFar("2026-12", now).to).toBe("2026-12-18");
    expect(monthSoFar("2026-11", now).to).toBe("2026-11-30");
    expect(monthOf({ from: "2026-01-01", to: "2026-12-18" }, now)).toBeUndefined();
  });
});

describe("expectedDays", () => {
  it("lists each week of a weekly payment", () => {
    expect(expectedDays({ next_date: "2026-12-18", cadence: "weekly" }, "2026-12")).toEqual([
      "2026-12-18",
      "2026-12-25",
    ]);
  });

  it("keeps the 31st on the last day of short months", () => {
    const item = { next_date: "2027-01-31", cadence: "monthly" as const };
    expect(expectedDays(item, "2027-02")).toEqual(["2027-02-28"]);
    expect(expectedDays(item, "2027-03")).toEqual(["2027-03-31"]);
  });
});
