import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { authedFetch, createTestUserWithAccount, resetTestDb, uniqueTestEmail } from "../helpers";

type Item = {
  id: number;
  amount: string;
  description: string;
  kind: string;
  category_id: number | null;
  reviewed_at: string | null;
  merchant: { id: number; name: string } | null;
};
type Search = { items: Item[]; total: number; spending: number; income: number };

const ROWS = [
  { date: "2026-01-02", amount: -20, description: "Albert Heijn 1523" },
  { date: "2026-01-03", amount: -20, description: "Albert Heijn 1523" },
  { date: "2026-01-03", amount: -20, description: "Albert Heijn 1523" },
  { date: "2026-01-05", amount: -60, description: "bol.com" },
  { date: "2026-01-09", amount: 35, description: "Retour bol.com" },
  { date: "2026-01-10", amount: -10, description: "Corner Place 11" },
  { date: "2026-01-12", amount: -12, description: "Corner Place 11" },
  { date: "2026-01-20", amount: -300, description: "Overboeking naar spaarrekening" },
  { date: "2026-01-25", amount: 3000, description: "Salaris Acme" },
];

describe("Transaction tools", () => {
  let token: string;
  let accountId: number;
  let otherToken: string;
  let categories: { id: number; name: string; parent_id: number | null }[];

  const send = (path: string, method: string, body: unknown, as = token) =>
    authedFetch(path, as, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const search = async (query = "") =>
    (await (
      await authedFetch(`/api/transaction/search?limit=200${query}`, token)
    ).json()) as Search;
  const categoryId = (name: string) => categories.find((item) => item.name === name)!.id;

  beforeAll(async () => {
    const mine = await createTestUserWithAccount({
      email: uniqueTestEmail("tools"),
      account: { name: "Everyday" },
    });
    ({ token, accountId } = mine);
    const other = await createTestUserWithAccount({
      email: uniqueTestEmail("other"),
      account: { name: "Not yours" },
    });
    otherToken = other.token;
    categories = (await (await authedFetch("/api/category", token)).json()) as typeof categories;
  });

  afterAll(resetTestDb);

  it("imports a statement and skips rows it already has", async () => {
    const first = await send("/api/transaction/import", "POST", {
      account_id: accountId,
      rows: ROWS,
    });
    expect(await first.json()).toMatchObject({ imported: 9, skipped: 0 });

    const again = await send("/api/transaction/import", "POST", {
      account_id: accountId,
      rows: [...ROWS, { date: "2026-01-28", amount: -5, description: "Something new" }],
    });
    expect(await again.json()).toMatchObject({ imported: 1, skipped: 9 });
  });

  it("won't import into someone else's account", async () => {
    const res = await send(
      "/api/transaction/import",
      "POST",
      { account_id: accountId, rows: ROWS },
      otherToken,
    );
    expect(res.status).toBe(404);
  });

  it("gives imported rows merchants, kinds and categories", async () => {
    const { items } = await search();
    const find = (text: string) => items.find((item) => item.description.startsWith(text))!;
    expect(find("Albert")).toMatchObject({
      merchant: { name: "Albert Heijn" },
      category_id: categoryId("Groceries"),
    });
    expect(find("Retour")).toMatchObject({
      kind: "refund",
      merchant: { name: "bol.com" },
      category_id: categoryId("Shopping"),
    });
    expect(find("Overboeking").kind).toBe("transfer");
    expect(find("Salaris").category_id).toBe(categoryId("Salary"));
    expect(find("Corner").merchant?.name).toBe("Corner Place");
    expect(find("Something").merchant).toBeNull();
  });

  it("totals leave out transfers and subtract refunds", async () => {
    const result = await search();
    expect(result).toMatchObject({ total: 10, income: 3000, spending: 112 });

    const flow = (await (
      await authedFetch("/api/insights/cash-flow?from=2026-01-01&to=2026-01-31", token)
    ).json()) as { income: number; spending: number };
    expect(flow).toMatchObject({ income: 3000, spending: 112 });

    const pace = (await (
      await authedFetch("/api/insights/spending-pace?month=2026-02", token)
    ).json()) as { month: number[]; previous: number[] };
    expect(pace.month).toHaveLength(28);
    expect(pace.previous).toHaveLength(31);
    expect(pace.previous.at(-1)).toBe(112);
    expect((await authedFetch("/api/insights/spending-pace?month=2026-13", token)).status).toBe(
      400,
    );
  });

  it("compares a month that is still going with the month before up to this day and time", async () => {
    const now = new Date();
    const then = new Date(now);
    then.setUTCDate(1);
    then.setUTCMonth(then.getUTCMonth() - 1);
    const start = new Date(then);
    start.setUTCHours(0, 0, 0, 0);
    const lastDay = new Date(Date.UTC(then.getUTCFullYear(), then.getUTCMonth() + 1, 0));
    then.setUTCDate(Math.min(now.getUTCDate(), lastDay.getUTCDate()));
    const add = async (at: Date, amount: string) =>
      (
        (await (
          await send("/api/transaction", "POST", {
            account_id: accountId,
            amount,
            currency: "EUR",
            timestamp: at.toISOString(),
            description: "Pace",
          })
        ).json()) as Item
      ).id;
    // The first minute of a month has nothing before it in the month before.
    const before = await add(new Date(Math.max(then.getTime() - 60_000, start.getTime())), "-7");
    const after = await add(new Date(then.getTime() + 3_600_000), "-5");

    const month = now.toISOString().slice(0, 7);
    const pace = (await (
      await authedFetch(`/api/insights/spending-pace?month=${month}`, token)
    ).json()) as { previous: number[]; previous_so_far: number | null };
    expect(pace.previous_so_far).toBe(7);

    const over = (await (
      await authedFetch("/api/insights/spending-pace?month=2026-02", token)
    ).json()) as { previous_so_far: number | null };
    expect(over.previous_so_far).toBeNull();
    for (const id of [before, after]) {
      await authedFetch(`/api/transaction/${id}`, token, { method: "DELETE" });
    }
  });

  it("leaves a kind you chose alone", async () => {
    const created = (await (
      await send("/api/transaction", "POST", {
        account_id: accountId,
        amount: "-75",
        currency: "EUR",
        timestamp: "2026-01-15T12:00:00.000Z",
        description: "To my own pocket",
        kind: "transfer",
      })
    ).json()) as Item;
    const topLevel = (await (
      await send("/api/category", "POST", { name: "For a moment" })
    ).json()) as { id: number };
    await send(`/api/transaction/${created.id}`, "PUT", {
      ...created,
      tag_ids: undefined,
      category_id: topLevel.id,
    });
    await authedFetch(`/api/category/${topLevel.id}`, token, { method: "DELETE" });
    await send("/api/transaction/enrich", "POST", {});
    const found = (await search("&q=pocket")).items[0]!;
    expect(found).toMatchObject({ kind: "transfer" });
    expect(found.reviewed_at).not.toBeNull();
    await authedFetch(`/api/transaction/${created.id}`, token, { method: "DELETE" });
  });

  it("gives the last twelve months of one merchant or category", async () => {
    const day = new Date().toISOString();
    const add = async (amount: string, kind?: string, timestamp = day) =>
      (await (
        await send("/api/transaction", "POST", {
          account_id: accountId,
          amount,
          currency: "EUR",
          timestamp,
          description: "Monthly trend",
          category_id: categories.find((item) => item.name === "Groceries")!.id,
          kind,
        })
      ).json()) as Item;
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    const made = [
      await add("-40"),
      await add("10", "refund"),
      await add("-500", "transfer"),
      // Not spent yet, and the list for this month stops today too.
      await add("-7", undefined, tomorrow),
    ];
    const months = async (query: string) =>
      (
        (await (await authedFetch(`/api/insights/months?${query}`, token)).json()) as {
          months: { month: string; spending: number }[];
        }
      ).months;

    const found = await months("q=monthly%20trend");
    expect(found).toHaveLength(12);
    expect(found.at(-1)).toMatchObject({ month: day.slice(0, 7), spending: 30 });
    expect(found.slice(0, -1).every((item) => item.spending === 0)).toBe(true);
    expect((await months("q=monthly%20trend&category=0")).at(-1)!.spending).toBe(0);
    for (const item of made)
      await authedFetch(`/api/transaction/${item.id}`, token, { method: "DELETE" });
  });

  it("keeps monthly budgets, and counts subcategories in them", async () => {
    const home = categories.find((item) => item.name === "Groceries")!;
    const put = (monthly_budget?: string | null) =>
      send(`/api/category/${home.id}`, "PUT", {
        name: home.name,
        parent_id: home.parent_id,
        monthly_budget,
      });
    const budgets = async (month = "2026-01") =>
      (
        (await (await authedFetch(`/api/insights/budgets?month=${month}`, token)).json()) as {
          budgets: unknown[];
        }
      ).budgets;

    for (const wrong of ["0", "-5", "lots"]) expect((await put(wrong)).status).toBe(400);
    expect((await put("50")).status).toBe(200);
    // Saving something else about the category leaves its budget alone.
    expect((await put()).status).toBe(200);
    expect(await budgets()).toMatchObject([{ category_id: home.id, budget: 50, spent: 60 }]);
    expect(await budgets("2026-02")).toMatchObject([
      { category_id: home.id, budget: 50, spent: 0 },
    ]);

    const parent = (await (
      await send("/api/category", "POST", { name: "Everything at home", monthly_budget: "100" })
    ).json()) as { id: number };
    const { parent_id } = home;
    home.parent_id = parent.id;
    expect((await put(null)).status).toBe(200);
    expect(await budgets()).toMatchObject([{ category_id: parent.id, budget: 100, spent: 60 }]);

    home.parent_id = parent_id;
    await put();
    await authedFetch(`/api/category/${parent.id}`, token, { method: "DELETE" });
    expect(await budgets()).toEqual([]);
  });

  it("searches names and amounts, and treats % as text", async () => {
    expect((await search("&q=albert")).total).toBe(3);
    expect((await search("&q=3000")).total).toBe(1);
    expect((await search("&q=%25")).total).toBe(0);
  });

  it("finds payments without a category", async () => {
    const { items, total } = await search();
    const without = await search("&category=0");
    expect(without.total).toBe(items.filter((item) => item.category_id == null).length);
    expect(without.total).toBeGreaterThan(0);
    expect(without.total).toBeLessThan(total);
  });

  it("doesn't change anything on a second run", async () => {
    await send("/api/transaction/enrich", "POST", {});
    const res = await send("/api/transaction/enrich", "POST", {});
    expect(await res.json()).toMatchObject({ updated: 0, recategorized: 0 });
  });

  it("applies a category to similar transactions and remembers it", async () => {
    const corner = (await search("&q=corner")).items;
    const category_id = categoryId("Hobbies");
    const res = await send("/api/transaction/bulk", "PATCH", {
      ids: [corner[0]!.id],
      category_id,
      apply_to_similar: true,
    });
    expect(await res.json()).toMatchObject({ updated: 1, similar: 1 });

    await send("/api/transaction/import", "POST", {
      account_id: accountId,
      rows: [{ date: "2026-02-01", amount: -14, description: "Corner Place 11" }],
    });
    const after = (await search("&q=corner")).items;
    expect(after.map((item) => item.category_id)).toEqual([category_id, category_id, category_id]);
  });

  it("follows the newest choice for a shop, but not an exception", async () => {
    const file = async (id: number, name: string, extra = {}) =>
      (await (
        await send("/api/transaction/bulk", "PATCH", {
          ids: [id],
          category_id: categoryId(name),
          ...extra,
        })
      ).json()) as { similar: number; previous: unknown[] };
    const names = async () => {
      const items = (await search("&q=quibble")).items;
      return Object.fromEntries(
        items.map((item) => [
          item.description.slice(-1),
          categories.find((entry) => entry.id === item.category_id)?.name,
        ]),
      );
    };
    const enrich = () => send("/api/transaction/enrich", "POST", {});
    await send("/api/transaction/import", "POST", {
      account_id: accountId,
      rows: [1, 2, 3, 4, 5].map((i) => ({
        date: `2025-03-0${i}`,
        amount: -i,
        description: `Quibble Store 1${i}`,
      })),
    });
    const ids = new Map(
      (await search("&q=quibble")).items.map((item) => [item.description.slice(-1), item.id]),
    );
    const untouched = await names();

    const first = await file(ids.get("1")!, "Hobbies");
    expect(first.similar).toBe(4);
    await send("/api/transaction/bulk/restore", "PATCH", { previous: first.previous });
    await enrich();
    expect(await names()).toEqual(untouched);

    await file(ids.get("1")!, "Hobbies");
    await file(ids.get("2")!, "Hobbies");
    expect((await file(ids.get("3")!, "Shopping", { apply_to_similar: false })).similar).toBe(0);
    const excepted = { 1: "Hobbies", 2: "Hobbies", 3: "Shopping", 4: "Hobbies", 5: "Hobbies" };
    await enrich();
    expect(await names()).toEqual(excepted);

    // One newer choice beats two older ones, for what wasn't sorted by hand.
    const put = async (nr: string, change: object) => {
      const path = `/api/transaction/${ids.get(nr)}`;
      const { account_id, amount, currency, timestamp, description, merchant_id, category_id } =
        (await (await authedFetch(path, token)).json()) as Record<string, unknown>;
      const body = { account_id, amount, currency, timestamp, description, merchant_id };
      const res = await send(path, "PUT", { ...body, category_id, ...change });
      expect(res.status, await res.clone().text()).toBe(200);
    };
    await put("4", { category_id: categoryId("Pets") });
    const newest = { ...excepted, 4: "Pets", 5: "Pets" };
    expect(await names()).toEqual(newest);
    // Neither a note nor saying it was checked makes an old choice new.
    await put("2", { notes: "With a friend" });
    expect(await names()).toEqual(newest);
    await send("/api/transaction/bulk", "PATCH", { ids: [ids.get("1")] });
    await enrich();
    expect(await names()).toEqual(newest);
  });

  it("rejects bulk edits that touch someone else's data", async () => {
    const [item] = (await search()).items;
    const theirs = await send(
      "/api/transaction/bulk",
      "PATCH",
      { ids: [item!.id], kind: "transfer" },
      otherToken,
    );
    expect(theirs.status).toBe(404);

    const otherCategories = (await (await authedFetch("/api/category", otherToken)).json()) as {
      id: number;
    }[];
    const res = await send("/api/transaction/bulk", "PATCH", {
      ids: [item!.id],
      category_id: otherCategories[0]!.id,
    });
    expect(res.status).toBe(404);
  });

  it("never overrides a reviewed transaction", async () => {
    const [item] = (await search("&q=albert")).items;
    await send("/api/transaction/bulk", "PATCH", {
      ids: [item!.id],
      category_id: categoryId("Pets"),
    });
    await send("/api/transaction/enrich", "POST", {});
    const again = (await search("&q=albert")).items.find((row) => row.id === item!.id)!;
    expect(again.category_id).toBe(categoryId("Pets"));
  });

  it("sends a deleted category's transactions to its parent, or back to review", async () => {
    const make = async (name: string, parent_id?: number) =>
      (
        (await (
          await send("/api/category", "POST", { name, parent_id, classification: "expense" })
        ).json()) as { id: number }
      ).id;
    const parent = await make("Outer");
    const child = await make("Inner", parent);
    const id = (await search("&q=something")).items[0]!.id;
    await send("/api/transaction/bulk", "PATCH", { ids: [id], category_id: child });

    expect((await authedFetch(`/api/category/${child}`, token, { method: "DELETE" })).status).toBe(
      200,
    );
    expect((await search("&q=something")).items[0]!.category_id).toBe(parent);
    expect((await authedFetch(`/api/category/${parent}`, token, { method: "DELETE" })).status).toBe(
      200,
    );
    expect((await search("&q=something")).items[0]).toMatchObject({
      category_id: null,
      reviewed_at: null,
    });
  });

  it("won't put a category inside itself or inside someone else's", async () => {
    const pets = categoryId("Pets");
    const child = (await (
      await send("/api/category", "POST", {
        name: "Vet",
        parent_id: pets,
        classification: "expense",
      })
    ).json()) as { id: number };
    const loop = await send(`/api/category/${pets}`, "PUT", { name: "Pets", parent_id: child.id });
    expect(loop.status).toBe(400);

    const theirs = (await (await authedFetch("/api/category", otherToken)).json()) as {
      id: number;
    }[];
    const foreign = await send(`/api/category/${pets}`, "PUT", {
      name: "Pets",
      parent_id: theirs[0]!.id,
    });
    expect(foreign.status).toBe(404);
  });

  it("keeps chat and billing paused", async () => {
    expect((await send("/api/chat", "POST", { messages: [] })).status).toBe(403);
  });

  it("changes everything that matches, then puts it back", async () => {
    const before = await search("&q=corner");
    expect(before.total).toBeGreaterThan(1);
    const changed = (await (
      await send("/api/transaction/bulk", "PATCH", {
        filter: { q: "corner" },
        category_id: categoryId("Fitness"),
      })
    ).json()) as { updated: number; previous: unknown[] };
    expect(changed.updated).toBe(before.total);
    expect(
      (await search("&q=corner")).items.every((i) => i.category_id === categoryId("Fitness")),
    ).toBe(true);

    const theirs = await send(
      "/api/transaction/bulk/restore",
      "PATCH",
      { previous: changed.previous },
      otherToken,
    );
    expect(await theirs.json()).toEqual({ restored: 0 });
    const undone = await send("/api/transaction/bulk/restore", "PATCH", {
      previous: changed.previous,
    });
    expect(await undone.json()).toEqual({ restored: before.total });
    const fields = ({ items }: Search) =>
      items.map(({ id, category_id, kind, reviewed_at }) => ({
        id,
        category_id,
        kind,
        reviewed_at,
      }));
    expect(fields(await search("&q=corner"))).toEqual(fields(before));
  });

  it("deletes several at once and corrects the balance", async () => {
    const balance = async () => {
      const res = await authedFetch(`/api/account/${accountId}`, token);
      return Number(((await res.json()) as { account: { value: string } }).account.value);
    };
    const start = await balance();
    const { items } = await search("&q=corner");
    const ids = items.map((item) => item.id);
    const denied = await send("/api/transaction/bulk/delete", "POST", { ids }, otherToken);
    expect(denied.status).toBe(404);
    const res = await send("/api/transaction/bulk/delete", "POST", { ids });
    expect(await res.json()).toEqual({ deleted: ids.length, skipped: 0 });
    expect((await search("&q=corner")).total).toBe(0);
    expect(await balance()).toBeCloseTo(
      start - items.reduce((sum, item) => sum + Number(item.amount), 0),
    );
  });

  it("wants either ids or a filter", async () => {
    expect((await send("/api/transaction/bulk", "PATCH", { kind: "refund" })).status).toBe(400);
  });
});
