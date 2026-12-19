import { describe, expect, it } from "vitest";

import { LEGACY_CATEGORY_RENAMES } from "../../src/lib/categories";
import { normalizeMerchantName, websiteToLogoUrl } from "../../src/lib/enrich-transaction";
import { filterLockedUpdate, valuesEquivalent } from "../../src/lib/locked-attributes";
import { parseProviderTimestamp } from "../../src/lib/provider-timestamp";

describe("enrich transaction", () => {
  it("strips processor noise without inventing brand names", () => {
    expect(normalizeMerchantName("UBER   * EATS PENDING")).toBe("Uber * Eats");
    expect(normalizeMerchantName("APPLE.COM/BILL")).toBe("Apple");
    expect(normalizeMerchantName("Albert Heijn 1106")).toBe("Albert Heijn");
    expect(normalizeMerchantName("Q-Park Operations Holding BV via Mollie")).toBe(
      "Q-Park Operations Holding Bv",
    );
    expect(normalizeMerchantName("SumUp  *PARK AMSTERDAM")).toBe("Park Amsterdam");
    expect(normalizeMerchantName("PayPal (Europe) SCA")).toBe("Paypal (Europe) Sca");
    expect(normalizeMerchantName("PAYPAL *CORNER SHOP")).toBe("Corner Shop");
    expect(normalizeMerchantName("transaction")).toBeNull();
    expect(normalizeMerchantName("E.LECLERC")).toBe("E.Leclerc");
  });

  it("builds favicon urls from websites only", () => {
    expect(websiteToLogoUrl("https://apple.com")).toContain("apple.com");
    expect(websiteToLogoUrl("uber.com")).toContain("uber.com");
    expect(websiteToLogoUrl(null)).toBeNull();
  });

  it("renames legacy defaults onto the Talvo-style set", () => {
    expect(LEGACY_CATEGORY_RENAMES["Car Expenses"]).toBe("Transport");
    expect(LEGACY_CATEGORY_RENAMES.Services).toBe("Subscriptions");
    expect(LEGACY_CATEGORY_RENAMES["Food & Drink"]).toBe("Drinks & Dining");
  });
});

describe("provider timestamps", () => {
  it("stores date-only values at UTC noon", () => {
    expect(parseProviderTimestamp("2026-01-15")?.toISOString()).toBe("2026-01-15T12:00:00.000Z");
    expect(parseProviderTimestamp("2026-01-15T00:00:00.000Z")?.toISOString()).toBe(
      "2026-01-15T12:00:00.000Z",
    );
    expect(parseProviderTimestamp("2026-01-15T13:45:00.000Z")?.toISOString()).toBe(
      "2026-01-15T13:45:00.000Z",
    );
  });
});

describe("locked attribute updates", () => {
  it("allows unchanged locked fields and unlocked category edits", () => {
    const existing = {
      amount: "-12.50",
      description: "Cafe",
      category_id: 3,
    };
    const { allowed, blocked } = filterLockedUpdate(
      {
        amount: "-12.50",
        description: "Cafe",
        category_id: 9,
      },
      { amount: true, description: true },
      existing,
    );
    expect(blocked).toEqual([]);
    expect(allowed).toEqual({ category_id: 9 });
    expect(valuesEquivalent("-12.50", -12.5)).toBe(true);
  });
});
