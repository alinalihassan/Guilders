import { describe, expect, it } from "vitest";

import { matchMerchants } from "./match-merchants";

const merchants = ["Café Olivier", "Albert Heijn", "Lidl", "Alpha Café", "Heineken"].map(
  (name) => ({ name }),
);
const names = (text: string, limit?: number) =>
  matchMerchants(merchants, text, limit).map((item) => item.name);

describe("matchMerchants", () => {
  it("puts names that start with it before later words, and ignores accents", () => {
    expect(names("cafe")).toEqual(["Café Olivier", "Alpha Café"]);
    expect(names("HEI")).toEqual(["Heineken", "Albert Heijn"]);
  });

  it("doesn't match in the middle of a word, or nothing at all", () => {
    expect(names("eine")).toEqual([]);
    expect(names("  ")).toEqual([]);
  });

  it("stops at the limit", () => {
    expect(names("al", 1)).toEqual(["Albert Heijn"]);
  });
});
