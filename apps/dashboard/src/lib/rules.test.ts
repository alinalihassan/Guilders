import { describe, expect, it } from "vitest";

import {
  conditionParts,
  draftFromRule,
  draftFromTransaction,
  EMPTY_DRAFT,
  hasAmounts,
  missingFromDraft,
  payloadFromDraft,
  textChoices,
} from "./rules";

const options = { money: (value: number) => String(value), accountName: () => "Main" };

describe("rules", () => {
  it("only sends the parts that are switched on", () => {
    const payload = payloadFromDraft({
      ...EMPTY_DRAFT,
      text: "  spotify ",
      amount: "12",
      rename: "Spotify",
      tagIds: [3],
      accountIds: [1],
    });
    expect(payload).toMatchObject({
      payee_enabled: true,
      payee_value: "spotify",
      amount_enabled: false,
      amount_compare: null,
      amount_value: null,
      account_ids: [],
      rename_merchant: null,
      tag_ids: [],
    });
  });

  it("says what is still missing", () => {
    expect(missingFromDraft(EMPTY_DRAFT)).toMatch(/look for/);
    expect(missingFromDraft({ ...EMPTY_DRAFT, text: "rent" })).toMatch(/should happen/);
    expect(missingFromDraft({ ...EMPTY_DRAFT, text: "rent", categoryId: 1 })).toBeNull();
    const between = {
      ...EMPTY_DRAFT,
      hasAmount: true,
      compare: "between" as const,
      amount: "10",
      categoryId: 1,
    };
    expect(hasAmounts(between)).toBe(false);
    expect(missingFromDraft(between)).toMatch(/both amounts/);
    expect(missingFromDraft({ ...between, amountMax: "12,50" })).toBeNull();
    // A direction is enough to look for.
    expect(
      missingFromDraft({ ...EMPTY_DRAFT, hasAmount: true, direction: "income", categoryId: 1 }),
    ).toBeNull();
  });

  it("comes back from a saved rule the way it was written", () => {
    const draft = {
      ...EMPTY_DRAFT,
      text: "albert heijn",
      hasAmount: true,
      direction: "spending" as const,
      compare: "lt" as const,
      amount: "8",
      categoryId: 4,
      hasRename: true,
      rename: "AH to go",
    };
    const saved = {
      ...payloadFromDraft(draft),
      amount_value: "8.0000",
      id: 1,
      user_id: "u",
      enabled: true,
      position: 0,
      decided: 0,
      created_at: new Date(),
      updated_at: new Date(),
    };
    expect(draftFromRule(saved as Parameters<typeof draftFromRule>[0])).toEqual(draft);
    expect(conditionParts(saved as Parameters<typeof draftFromRule>[0], options)).toEqual([
      "contains “albert heijn”",
      "money out under 8",
    ]);
  });

  it("starts a rule from a payment", () => {
    expect(
      draftFromTransaction({ amount: "2500", description: "ACME  BV salaris", categoryId: 2 }),
    ).toMatchObject({
      text: "ACME BV salaris",
      direction: "income",
      hasAmount: true,
      categoryId: 2,
    });
    expect(
      draftFromTransaction({ amount: "-4", description: "x", merchantName: "Corner Place" }),
    ).toMatchObject({ text: "Corner Place", direction: "spending" });
  });

  it("keeps the amount and the account of the payment ready, but out of the rule", () => {
    const draft = draftFromTransaction({
      amount: "-12.50",
      description: "x",
      merchantName: "Gym",
      accountId: 7,
      tagIds: [4],
    });
    expect(draft).toMatchObject({ amount: "12.5", compare: "none", accountIds: [7] });
    expect(payloadFromDraft(draft)).toMatchObject({
      amount_compare: null,
      amount_value: null,
      account_ids: [],
      tag_ids: [4],
    });
    expect(payloadFromDraft({ ...draft, compare: "eq", hasAccounts: true })).toMatchObject({
      amount_compare: "eq",
      amount_value: "12.5",
      account_ids: [7],
    });
  });

  it("offers the texts of a payment that are worth looking for", () => {
    expect(
      textChoices({
        merchantName: "Beef Chief",
        description: "Congratulations, you won back 1% of your € 18,50 payment at Beef Chief!",
      }),
    ).toEqual(["Beef Chief", "Congratulations, you won back"]);
    expect(textChoices({ description: "Zorgtoeslag  januari" })).toEqual(["Zorgtoeslag januari"]);
    expect(textChoices({ merchantName: "Spotify", description: "SPOTIFY" })).toEqual(["Spotify"]);
    expect(textChoices({ description: "1234 5678" })).toEqual(["1234 5678"]);
  });
});
