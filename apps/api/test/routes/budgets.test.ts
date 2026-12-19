import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { authedFetch, resetTestDb, signUpTestUser, uniqueTestEmail } from "../helpers";

type Figures = { spent: number; upcoming: number; usual: number };
type Budgets = {
  total: { budget: number; spent: number; upcoming: number };
  outside: Figures;
  usual_income: number;
  budgets: (Figures & { category_id: number; within_id: number | null; budget: number })[];
  others: (Figures & { category_id: number | null })[];
};

/** The 1st of a month counted from this one, or another day in it. */
function day(months: number, date = 1): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + months, date, 12))
    .toISOString()
    .slice(0, 10);
}

describe("Budgets", () => {
  let token: string;
  let account: { id: number };
  let food: { id: number };
  let lunch: { id: number };
  let fun: { id: number };
  let pay: { id: number };

  const send = (path: string, method: string, body: unknown) =>
    authedFetch(path, token, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const make = async <T = { id: number }>(path: string, body: unknown) =>
    (await (await send(path, "POST", body)).json()) as T;
  const budgets = async (month = day(0).slice(0, 7)) =>
    (await (await authedFetch(`/api/insights/budgets?month=${month}`, token)).json()) as Budgets;
  const set = (list: [number, string | null][]) =>
    send("/api/insights/budgets", "PUT", {
      budgets: list.map(([category_id, budget]) => ({ category_id, budget })),
    });

  beforeAll(async () => {
    token = (await signUpTestUser(uniqueTestEmail("budgets"))).token;
    account = await make("/api/account", {
      name: "Daily",
      type: "asset",
      subtype: "depository",
      value: "1000",
      currency: "EUR",
    });
    const category = (name: string, more = {}) =>
      make("/api/category", { name, classification: "expense", ...more });
    food = await category("Test food");
    lunch = await category("Test lunch", { parent_id: food.id });
    fun = await category("Test fun");
    pay = await category("Test pay", { classification: "income" });
    const add = (amount: string, date: string, category_id: number) =>
      make("/api/transaction", {
        account_id: account.id,
        amount,
        currency: "EUR",
        timestamp: `${date}T12:00:00.000Z`,
        description: "Something",
        category_id,
      });
    // Three full months, one of them with something out of the ordinary.
    for (const [back, groceries] of [
      [-3, "-200"],
      [-2, "-900"],
      [-1, "-220"],
    ] as const) {
      await add(groceries, day(back, 2), food.id);
      await add("-30", day(back, 3), lunch.id);
      await add("2000", day(back, 4), pay.id);
    }
    await add("-40", day(0), food.id);
    await add("-10", day(0), lunch.id);
    await add("-25", day(0), fun.id);
  });

  afterAll(() => resetTestDb());

  it("says what is usual, without one odd month deciding it", async () => {
    const found = await budgets();
    expect(found.budgets).toEqual([]);
    expect(found.usual_income).toBe(2000);
    // Subcategories are part of the one above until one of them has its own budget.
    expect(found.others).toEqual([
      { category_id: food.id, spent: 50, upcoming: 0, usual: 250 },
      { category_id: fun.id, spent: 25, upcoming: 0, usual: 0 },
    ]);
    expect(found.outside).toEqual({ spent: 75, upcoming: 0, usual: 250 });
  });

  it("counts a budget inside another one once", async () => {
    expect(
      (
        await set([
          [food.id, "300"],
          [lunch.id, "40"],
        ])
      ).status,
    ).toBe(200);
    const found = await budgets();
    expect(found.total).toEqual({ budget: 300, spent: 50, upcoming: 0 });
    expect(found.budgets.map((item) => [item.category_id, item.within_id, item.spent])).toEqual([
      [lunch.id, food.id, 10],
      [food.id, null, 50],
    ]);
    expect(found.others.map((item) => item.category_id)).toEqual([fun.id]);
    expect(found.outside.spent).toBe(25);

    // With only the inner one, what is left of the outer one is outside.
    await set([[food.id, null]]);
    const inner = await budgets();
    expect(inner.total.spent).toBe(10);
    expect(inner.others.find((item) => item.category_id === food.id)).toMatchObject({
      spent: 40,
      usual: 220,
    });
    await set([[lunch.id, null]]);
  });

  it("saves all or nothing, and only for money out of your own", async () => {
    const other = (await signUpTestUser(uniqueTestEmail("budgets-other"))).token;
    expect((await set([[food.id, "0"]])).status).toBe(400);
    expect((await set([])).status).toBe(400);
    expect(
      (
        await set([
          [food.id, "100"],
          [pay.id, "100"],
        ])
      ).status,
    ).toBe(400);
    const theirs = await authedFetch("/api/insights/budgets", other, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ budgets: [{ category_id: food.id, budget: "5" }] }),
    });
    expect(theirs.status).toBe(404);
    expect((await budgets()).budgets).toEqual([]);
  });

  it("counts bills that are still to come, in this month only", async () => {
    const merchant = await make("/api/merchant", { name: "Test streaming" });
    await set([[fun.id, "50"]]);
    const now = new Date();
    const lastDay = day(1, 0);
    const payment = await make("/api/transaction", {
      account_id: account.id,
      amount: "-15",
      currency: "EUR",
      // A year ago, on the last day of this month, so it always comes back within it.
      timestamp: `${now.getUTCFullYear() - 1}${lastDay.slice(4).replace("02-29", "02-28")}T12:00:00.000Z`,
      description: "Streaming",
      merchant_id: merchant.id,
      category_id: fun.id,
    });
    const plan = await send("/api/insights/recurring", "POST", {
      transaction_id: payment.id,
      cadence: "yearly",
    });
    expect(plan.status).toBe(201);
    const found = await budgets();
    expect(found.budgets).toMatchObject([{ category_id: fun.id, spent: 25, upcoming: 15 }]);
    expect(found.total.upcoming).toBe(15);
    expect((await budgets(day(-1).slice(0, 7))).total.upcoming).toBe(0);
  });
});
