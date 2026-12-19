import { describe, expect, it } from "vitest";

import { formatDay } from "./date-range";

describe("formatDay", () => {
  const now = new Date("2026-12-18T12:00:00");
  it.each([
    ["2026-12-25", "Fri 25 Dec"],
    ["2027-01-01", "Fri 1 Jan"],
    ["2026-01-05", "Mon 5 Jan"],
    ["2025-12-18", "Thu 18 Dec 2025"],
    ["2027-12-25", "Sat 25 Dec 2027"],
  ])("writes %s as %s", (day, text) => {
    expect(formatDay(day, { weekday: true }, now)).toBe(text);
  });

  it("writes the year when asked", () => {
    expect(formatDay("2026-12-25", { year: true }, now)).toBe("25 Dec 2026");
  });
});
