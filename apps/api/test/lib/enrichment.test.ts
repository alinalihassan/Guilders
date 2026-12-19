import { describe, expect, it } from "vitest";

import { brandCategory, brandSite } from "../../src/lib/enrichment/brands";
import { classifyKind, findTransferPairs } from "../../src/lib/enrichment/classify";
import { categoryFromKeywords, findKnownMerchant } from "../../src/lib/enrichment/known-merchants";
import { merchantNameFrom, merchantText } from "../../src/lib/enrichment/merchant-name";
import { parseDescription } from "../../src/lib/enrichment/parse-description";
import { looksPersonal } from "../../src/lib/enrichment/personal-name";
import { detectRecurring, followPlan, nextDate } from "../../src/lib/enrichment/recurring";
import { tidyMerchantName } from "../../src/lib/enrichment/tidy-name";

const classify = (description: string, amount: number, extra = {}) =>
  classifyKind({
    description,
    amount,
    merchantName: null,
    categoryName: null,
    ownerName: "Jane Doe Smith",
    merchantIsUsuallyExpense: false,
    ...extra,
  }).kind;

describe("parseDescription", () => {
  it("finds the note and the payer in a paid-back request", () => {
    expect(parseDescription("Tikkie ID 0012, Burgers, Van J Doe, NL00BANK0123456789", 12)).toEqual({
      text: "Burgers",
      counterparty: "J Doe",
      via: "reimbursement",
    });
  });

  it.each([
    ["AAB INZ TIKKIE, Tikkie ID 0012, Burgers, Van J Doe, NL00BANK0123456789", 12, "reimbursement"],
    ["J Doe, paid with bunq.me by J Doe", 12, "reimbursement"],
    ['"Burgers\n10.50 USD, 1 USD = 0.90000 EUR", paid with bunq.me by J Doe', 12, "reimbursement"],
    ["J Doe via Tikkie, 000000000012 0000000000000034 Burgers NL00BANK0123456789", -12, "request"],
    [
      "J Doe via ING Betaalverzoek, NL00BANK0123456789 0000000000000000 Burgers NL00BANK0123456789",
      -12,
      "request",
    ],
    ["Corner Shop, Refund from Corner Shop", 12, "refund"],
    ["Corner Shop, Order 12", -12, null],
  ])("reads past the name a bank puts first: %s", (description, amount, via) => {
    expect(parseDescription(description, amount).via).toBe(via);
  });

  it("finds the shop in what the bank says about cashback", () => {
    const text =
      "Congratulations, you won back 1% of your € 12,50 payment at Corner Shop, simply by using your bunq Card!";
    expect(parseDescription(text, 0.13)).toEqual({
      text: "Corner Shop",
      counterparty: null,
      via: "refund",
    });
  });

  it("never takes the one who asks for the money as the shop", () => {
    expect(
      parseDescription(
        "J Doe via Tikkie, 000000000012 0000000000000034 Burgers NL00BANK0123456789",
        -12,
      ),
    ).toEqual({ text: "Burgers", counterparty: "J Doe", via: "request" });
  });

  it("drops the card location", () => {
    expect(parseDescription("Blue Bottle AMSTERDAM, NL", -4).text).toBe("Blue Bottle");
  });

  it("never returns nothing", () => {
    expect(parseDescription("123456789012", -4).text).not.toBe("");
  });
});

describe("merchantNameFrom", () => {
  it.each([
    ["PRIMERA 3312", "Primera"],
    ["HEMA EV034", "HEMA"],
    ["Vesteda Woningbeheer huur", "Vesteda Woningbeheer"],
    ["Salaris Acme Software BV", "Acme Software"],
    ["www.kiosk.nl*83729", "kiosk.nl"],
  ])("%s becomes %s", (text, name) => {
    expect(merchantNameFrom(text)).toBe(name);
  });

  it("ignores references and long notes", () => {
    expect(merchantNameFrom("8837261 99120")).toBeNull();
    expect(merchantNameFrom("thanks for the lovely evening we had last week")).toBeNull();
  });
});

describe("tidyMerchantName", () => {
  it.each([
    [".Uber.Com", "Uber"],
    ["Uber *Trip", "Uber"],
    ["Uber * Eats", "Uber Eats"],
    ["Github, Inc.", "GitHub"],
    ["Mcdonald'S Spaklerweg", "McDonald's"],
    ["Renato'S Pizzeria", "Renato's Pizzeria"],
    ["Total Nn001614 Amsterd", "Total Amsterd"],
    ["Corner Shop B.V. Via Stichting Mollie Payments", "Corner Shop"],
    ["Nyx*Vendingwork", "Vendingwork"],
    ["Pp_Harbour", "Harbour"],
    ["Sp Hilltop Boards", "Hilltop Boards"],
    ["Gymly By Adyen", "Gymly"],
    ["Spar City", "Spar City"],
    ["Google *Google One", "Google One"],
    ["(Europe) Sarl Et Cie Sca, Lc1420d841", "PayPal"],
    ["Asr Ikz Zorg", "a.s.r."],
    // Nothing to tidy.
    ["650 Industries", "650 Industries"],
    ["E.Leclerc", "E.Leclerc"],
    ["a.s.r.", "a.s.r."],
    ["Kevin Baker BV", "Kevin Baker BV"],
    ["Booking.Com Campus", "Booking.Com Campus"],
    ["Parking At Shell", "Parking At Shell"],
  ])("%s becomes %s", (raw, name) => {
    expect(tidyMerchantName(raw)).toBe(name);
    expect(tidyMerchantName(name)).toBe(name);
  });
});

describe("merchantText", () => {
  it.each([
    ["Corner Shop, Order 12 was cancelled", 12, "Corner Shop"],
    ["Refund: Corner Shop", 12, "Corner Shop"],
    ["Mw J Doe, Groceries", 12, null],
    ["Lydia Doe, Trimis prin Revolut", 12, null],
    ["J Doe, paid with bunq.me by J Doe", 12, null],
    ["Corner Shop, Order 12", -12, "Corner Shop, Order 12"],
  ])("%s (%d) is about %s", (description, amount, text) => {
    expect(merchantText(parseDescription(description, amount), amount)).toBe(text);
  });
});

describe("classifyKind", () => {
  it.each([
    ["Overboeking naar spaarrekening", -300, "transfer"],
    ["Jane Doe", 250, "transfer"],
    ["DEGIRO deposit", -500, "transfer"],
    ["Retour bol.com", 35, "refund"],
    ["Salaris Acme", 3650, "standard"],
    ["Albert Heijn", -20, "standard"],
  ])("%s (%d) is a %s", (description, amount, kind) => {
    expect(classify(description as string, amount as number)).toBe(kind);
  });

  it("treats money from a shop you normally pay as a refund", () => {
    expect(classify("Zalando", 40, { merchantIsUsuallyExpense: true })).toBe("refund");
  });
});

describe("findTransferPairs", () => {
  const row = (id: number, accountId: number, amount: number, day: number) => ({
    id,
    accountId,
    amount,
    currency: "EUR",
    description: `row ${id}`,
    time: Date.UTC(2026, 0, day),
  });

  it("pairs equal amounts between accounts and uses each row once", () => {
    expect(findTransferPairs([row(1, 1, -100, 1), row(2, 2, 100, 2), row(3, 2, 100, 3)])).toEqual([
      [1, 2],
    ]);
  });

  it("leaves distant dates and the same account alone", () => {
    expect(findTransferPairs([row(1, 1, -100, 1), row(2, 2, 100, 20)])).toEqual([]);
    expect(findTransferPairs([row(1, 1, -100, 1), row(2, 1, 100, 1)])).toEqual([]);
  });
});

describe("detectRecurring", () => {
  let id = 0;
  const pay = (date: string, amount: number, merchantId = 1) => ({
    id: (id += 1),
    merchantId,
    amount,
    currency: "EUR",
    categoryId: null,
    date,
  });
  const months = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05"];

  it("finds a monthly bill whose amount varies", () => {
    const [bill, ...rest] = detectRecurring(
      months.map((month, i) => pay(`${month}-20`, -100 - i * 8)),
      "2026-05-25",
    );
    expect(rest).toEqual([]);
    expect(bill).toMatchObject({ cadence: "monthly", next_date: "2026-06-20", occurrences: 5 });
  });

  it("separates two subscriptions from one company", () => {
    const rows = months.flatMap((month) => [pay(`${month}-03`, -2.99), pay(`${month}-17`, -9.99)]);
    const found = detectRecurring(rows, "2026-05-25");
    expect(found.map((item) => item.amount).toSorted()).toEqual([-2.99, -9.99]);
  });

  it("follows a bill whose price creeps up next to another from the same company", () => {
    const year = Array.from({ length: 9 }, (_, i) => `2026-0${i + 1}`);
    const rows = year.flatMap((month, i) => [
      pay(`${month}-08`, i < 5 ? -52.5 : -54.23),
      pay(`${month}-25`, [-25, -25, -25, -26, -26, -26, -27.4, -27.1, -27.1][i]!),
    ]);
    const found = detectRecurring(rows, "2026-09-26");
    expect(found.map((item) => [item.cadence, item.occurrences])).toEqual([
      ["monthly", 9],
      ["monthly", 9],
    ]);
  });

  it("doesn't mistake groceries of similar size for a subscription", () => {
    const rows = months.flatMap((month, i) => [
      pay(`${month}-04`, -69.1 - i * 0.4),
      pay(`${month}-11`, -21.5 - i * 3),
      pay(`${month}-13`, -44.2 + i * 5),
    ]);
    expect(detectRecurring(rows, "2026-05-25")).toEqual([]);
  });

  it("forgets payments that stopped", () => {
    const rows = [...months.slice(0, 3).map((m) => pay(`${m}-05`, -10)), pay("2026-08-01", -1, 2)];
    expect(detectRecurring(rows, "2026-08-02")).toEqual([]);
  });

  describe("followPlan", () => {
    const plan = (payment: ReturnType<typeof pay>, cadence: "monthly" | "yearly") => ({
      id: 7,
      merchantId: payment.merchantId,
      transactionId: payment.id,
      cadence,
      amount: payment.amount,
      currency: "EUR",
      date: payment.date,
    });

    it("expects a yearly payment again after one", () => {
      const payment = pay("2026-03-03", -89.9);
      const rows = [payment, pay("2026-05-01", -5, 2)];
      const found = followPlan(plan(payment, "yearly"), rows, "2026-05-02", new Set());
      expect(found).toMatchObject({
        key: "plan:7",
        next_date: "2027-03-03",
        occurrences: 1,
        missed_date: null,
      });
      expect(found.monthly_amount).toBeCloseTo(-89.9 / 12);
    });

    it("recognises the next one at a new price, between other payments there", () => {
      const first = pay("2025-03-03", -49.9);
      const next = pay("2026-03-05", -54.9);
      const others = [pay("2026-02-20", -12), pay("2026-03-06", -70), pay("2026-04-10", -49.9)];
      const taken = new Set<number>();
      const found = followPlan(
        plan(first, "yearly"),
        [first, next, ...others],
        "2026-04-11",
        taken,
      );
      expect([...taken]).toEqual([first.id, next.id]);
      expect(found).toMatchObject({ amount: -49.9, last_amount: -54.9, next_date: "2027-03-05" });
    });

    it("finds earlier ones, and believes a big change when there is one payment", () => {
      const first = pay("2024-03-03", -30);
      const second = pay("2025-03-03", -60);
      for (const start of [first, second]) {
        const rows = [first, second];
        const found = followPlan(plan(start, "yearly"), rows, "2025-06-01", new Set());
        expect(found).toMatchObject({ occurrences: 2, amount: -30, last_amount: -60 });
      }
    });

    it("says when one didn't come, until it does", () => {
      const first = pay("2025-03-03", -30);
      const rows = [first, pay("2026-04-20", -5, 2)];
      const at = (extra: typeof rows) =>
        followPlan(plan(first, "yearly"), [...rows, ...extra], "2026-04-21", new Set()).missed_date;
      expect(at([])).toBe("2026-03-03");
      expect(at([pay("2026-03-20", -30)])).toBeNull();
    });

    it("works before anything was paid", () => {
      const coming = { ...plan(pay("2026-09-01", -20), "yearly"), transactionId: null };
      expect(followPlan(coming, [], "2026-05-01", new Set())).toMatchObject({
        next_date: "2026-09-01",
        last_date: null,
        last_amount: -20,
        history: [],
      });
    });
  });

  it("keeps month ends in short months", () => {
    expect(nextDate("2026-01-31", "monthly", "2026-02-01")).toBe("2026-02-28");
    expect(nextDate("2026-01-31", "monthly", "2026-03-01")).toBe("2026-03-31");
  });
});

describe("brandCategory", () => {
  it.each([
    ["Mercadona 4411", "Groceries"],
    ["SumUp *Mercadona", "Groceries"],
    ["De Bijenkorf Amsterdam", "Shopping"],
    ["Wizz Air Hungary", "Travel"],
  ])("%s is %s", (text, category) => {
    expect(brandCategory(text)).toBe(category);
  });

  it("doesn't guess", () => {
    expect(brandCategory("Zorblat")).toBeNull();
    expect(brandCategory("")).toBeNull();
  });
});

describe("categoryFromKeywords", () => {
  it("reads words inside longer ones", () => {
    expect(categoryFromKeywords("Stadsbakkerij Zuid")).toBe("Groceries");
    expect(categoryFromKeywords("Dierenarts Oost")).toBe("Pets");
    expect(categoryFromKeywords("Barcelona Trading")).toBeNull();
  });

  it("knows a bank card check-in", () => {
    expect(findKnownMerchant("NLOVA1B2C3D4E5F6G7 www.ovpay.nl")?.name).toBe("OVpay");
  });
});

describe("looksPersonal", () => {
  it.each(["Jan de Vries", "J. Smit", "JP Smit", "Hr K Aydin", "Doe Holding"])("%s is", (name) => {
    expect(looksPersonal(name, "Jane Doe")).toBe(true);
  });
  it.each(["Winkel 43", "Max Burgers BV", "H&M", "Blauwe Theehuis"])("%s isn't", (name) => {
    expect(looksPersonal(name, "Jane Doe")).toBe(false);
  });
});

describe("brandSite", () => {
  it("finds the website of a company, and never one for a person", () => {
    expect(brandSite("KPN")).toBe("kpn.com");
    expect(brandSite("Zorblat")).toBeNull();
    expect(brandSite("Holland2Stay")).toBe("holland2stay.com");
    expect(brandSite("Inm677")).toBeNull();
    expect(brandSite("Simon Smith")).toBeNull();
    expect(brandSite("")).toBeNull();
  });
});
