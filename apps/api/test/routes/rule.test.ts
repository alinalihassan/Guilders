import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { transactionTag } from "../../src/db/schema/tags";
import { transaction } from "../../src/db/schema/transactions";
import { createDb } from "../../src/lib/db";
import { authedFetch, createTestUserWithAccount, resetTestDb, uniqueTestEmail } from "../helpers";

type Item = {
  id: number;
  amount: string;
  description: string;
  kind: string;
  category_id: number | null;
  category_source: string | null;
  rule_id: number | null;
  reviewed_at: string | null;
  merchant: { id: number; name: string } | null;
  tags: { id: number }[];
};
type Saved = { id: number; changed: number; position: number; enabled: boolean };
type Preview = {
  count: number;
  changes: number;
  same: number;
  yours: number;
  earlier: number;
  samples: { state: string }[];
  payment: string | null;
};

const ROWS = [
  { date: "2026-01-02", amount: -20, description: "Albert Heijn 1523" },
  { date: "2026-01-03", amount: -4, description: "Albert Heijn 1523" },
  { date: "2026-01-04", amount: -22, description: "Albert Heijn 1523" },
  { date: "2026-01-10", amount: -10, description: "Corner Place 11" },
  { date: "2026-01-12", amount: -12, description: "Corner Place 11" },
  { date: "2026-01-15", amount: 900, description: "Zorgtoeslag januari" },
  { date: "2026-01-20", amount: -250, description: "Naar mijn beleggingen" },
];

describe("Rules", () => {
  let token: string;
  let accountId: number;
  let otherToken: string;
  let categories: { id: number; name: string }[];

  const send = (path: string, method: string, body?: unknown, as = token) =>
    authedFetch(path, as, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const all = async () =>
    (
      (await (await authedFetch("/api/transaction/search?limit=200", token)).json()) as {
        items: Item[];
      }
    ).items;
  const named = async (text: string) =>
    (await all()).filter((item) => item.description.startsWith(text));
  const categoryId = (name: string) => categories.find((item) => item.name === name)!.id;
  const categoryNames = (items: Item[]) =>
    items.map((item) => categories.find((found) => found.id === item.category_id)?.name ?? null);
  const create = async (body: unknown) => {
    const res = await send("/api/rule", "POST", body);
    expect(res.status, await res.clone().text()).toBe(200);
    return (await res.json()) as Saved;
  };
  const remove = (id: number) => send(`/api/rule/${id}`, "DELETE");
  const enrich = async () =>
    (await (await send("/api/transaction/enrich", "POST")).json()) as { updated: number };

  beforeAll(async () => {
    const mine = await createTestUserWithAccount({
      email: uniqueTestEmail("rules"),
      account: { name: "Everyday" },
    });
    ({ token, accountId } = mine);
    otherToken = (
      await createTestUserWithAccount({
        email: uniqueTestEmail("rules-other"),
        account: { name: "Not yours" },
      })
    ).token;
    categories = (await (await authedFetch("/api/category", token)).json()) as typeof categories;
    const res = await send("/api/transaction/import", "POST", {
      account_id: accountId,
      rows: ROWS,
    });
    expect(res.status, await res.clone().text()).toBe(200);
  });

  afterAll(resetTestDb);

  it("needs something to look for and something to do", async () => {
    const nothing = await send("/api/rule", "POST", { set_category_id: categoryId("Travel") });
    expect(nothing.status).toBe(400);
    const idle = await send("/api/rule", "POST", { payee_enabled: true, payee_value: "corner" });
    expect(idle.status).toBe(400);
    const blank = await send("/api/rule", "POST", {
      payee_enabled: true,
      payee_value: "  ",
      set_category_id: categoryId("Travel"),
    });
    expect(blank.status).toBe(400);
    const unknown = await send("/api/rule", "POST", {
      payee_enabled: true,
      payee_value: "corner",
      set_category_id: 2_000_000,
    });
    expect(unknown.status).toBe(404);
    expect(await (await authedFetch("/api/rule", token)).json()).toEqual([]);
  });

  it("files what nothing else could place, and lets go when it is deleted", async () => {
    expect(categoryNames(await named("Corner"))).toEqual([null, null]);
    const overview = (await (await authedFetch("/api/rule/overview", token)).json()) as {
      suggestions: { text: string; direction: string; count: number }[];
    };
    expect(overview.suggestions).toContainEqual({
      text: "Corner Place",
      direction: "spending",
      count: 2,
    });

    const rule = await create({
      payee_enabled: true,
      payee_value: "CORNER  place",
      set_category_id: categoryId("Drinks & Dining"),
    });
    expect(rule.changed).toBe(2);
    const filed = await named("Corner");
    expect(categoryNames(filed)).toEqual(["Drinks & Dining", "Drinks & Dining"]);
    expect(filed.every((item) => item.category_source === "rule" && item.rule_id === rule.id)).toBe(
      true,
    );
    expect(filed.every((item) => item.reviewed_at == null)).toBe(true);
    const [listed] = (await (await authedFetch("/api/rule", token)).json()) as {
      decided: number;
    }[];
    expect(listed!.decided).toBe(2);
    expect((await enrich()).updated).toBe(0);

    const gone = (await (await remove(rule.id)).json()) as { changed: number };
    expect(gone.changed).toBe(2);
    const freed = await named("Corner");
    expect(categoryNames(freed)).toEqual([null, null]);
    // With no source the model gets to see them again.
    expect(freed.every((item) => item.category_source == null && item.rule_id == null)).toBe(true);
    expect((await enrich()).updated).toBe(0);
  });

  it("comes before what was worked out, and never before the user", async () => {
    const shop = await named("Albert Heijn");
    expect(categoryNames(shop)).toEqual(["Groceries", "Groceries", "Groceries"]);
    const mine = shop[0]!;
    const set = await send("/api/transaction/bulk", "PATCH", {
      ids: [mine.id],
      category_id: categoryId("Hobbies"),
    });
    expect(set.status, await set.clone().text()).toBe(200);
    // What the model guessed is a guess like any other.
    await createDb()
      .update(transaction)
      .set({ category_source: "ai" })
      .where(eq(transaction.id, shop[1]!.id));

    const draft = {
      payee_enabled: true,
      payee_value: "albert heijn",
      set_category_id: categoryId("Travel"),
    };
    const preview = (await (await send("/api/rule/preview", "POST", draft)).json()) as Preview;
    expect(preview).toMatchObject({ count: 3, changes: 2, same: 0, yours: 1, earlier: 0 });
    expect(preview.samples.map((item) => item.state)).toEqual(["change", "change", "yours"]);

    const rule = await create(draft);
    expect(rule.changed).toBe(2);
    const after = await named("Albert Heijn");
    expect(categoryNames(after).toSorted()).toEqual(["Hobbies", "Travel", "Travel"]);
    expect(after.find((item) => item.id === mine.id)!.category_source).toBe("user");
    const again = (await (
      await send("/api/rule/preview", "POST", { ...draft, id: rule.id })
    ).json()) as Preview;
    expect(again).toMatchObject({ count: 3, changes: 0, same: 2, yours: 1 });

    // Sorting the rest of the shop by hand leaves the rule's ones to the rule.
    const similar = (await (
      await send("/api/transaction/bulk", "PATCH", {
        ids: [mine.id],
        category_id: categoryId("Hobbies"),
        apply_to_similar: true,
      })
    ).json()) as { similar: number };
    expect(similar.similar).toBe(0);

    const off = await send(`/api/rule/${rule.id}`, "PUT", { enabled: false });
    expect(((await off.json()) as Saved).changed).toBe(2);
    expect(categoryNames(await named("Albert Heijn")).toSorted()).toEqual([
      "Hobbies",
      "Hobbies",
      "Hobbies",
    ]);
    await send(`/api/rule/${rule.id}`, "PUT", { enabled: true });
    expect(categoryNames(await named("Albert Heijn")).toSorted()).toEqual([
      "Hobbies",
      "Travel",
      "Travel",
    ]);
    expect((await enrich()).updated).toBe(0);
    await remove(rule.id);
  });

  it("lets the first rule choose, and follows a new order", async () => {
    const small = await create({
      payee_enabled: true,
      payee_value: "albert heijn",
      amount_enabled: true,
      amount_kind: "spending",
      amount_compare: "lt",
      amount_value: "5",
      set_category_id: categoryId("Drinks & Dining"),
    });
    const every = await create({
      payee_enabled: true,
      payee_match: "contains",
      payee_value: "Albert Heijn",
      set_category_id: categoryId("Travel"),
    });
    expect(every.position).toBeGreaterThan(small.position);
    const open = async () =>
      categoryNames((await named("Albert Heijn")).filter((item) => !item.reviewed_at)).toSorted();
    expect(await open()).toEqual(["Drinks & Dining", "Travel"]);

    const preview = (await (
      await send("/api/rule/preview", "POST", {
        payee_enabled: true,
        payee_value: "heijn",
        set_category_id: categoryId("Shopping"),
      })
    ).json()) as Preview;
    expect(preview).toMatchObject({ count: 3, changes: 0, earlier: 2, yours: 1 });

    // A rule made from one payment says what it does to that payment.
    const heijn = await named("Albert Heijn");
    const cheap = heijn.find((item) => Number(item.amount) === -4)!;
    const from = async (id: number) =>
      (
        (await (
          await send("/api/rule/preview", "POST", {
            payee_enabled: true,
            payee_value: "heijn",
            set_category_id: categoryId("Shopping"),
            transaction_id: id,
          })
        ).json()) as Preview
      ).payment;
    expect(await from(cheap.id)).toBe("earlier");
    expect(await from(heijn.find((item) => item.reviewed_at)!.id)).toBe("yours");
    expect(await from((await named("Corner Place"))[0]!.id)).toBe("missed");

    const atWork = async (id: number, as = token) =>
      send(`/api/rule/matching/${id}`, "GET", undefined, as);
    expect(await (await atWork(cheap.id)).json()).toEqual({
      applies: true,
      rules: [
        { id: small.id, files: true, names: false },
        { id: every.id, files: false, names: false },
      ],
    });
    expect(await (await atWork(heijn.find((item) => item.reviewed_at)!.id)).json()).toEqual({
      applies: false,
      rules: [{ id: every.id, files: false, names: false }],
    });
    expect((await atWork(cheap.id, otherToken)).status).toBe(404);

    const order = await send("/api/rule/order", "PUT", { ids: [every.id, small.id] });
    expect(await order.json()).toEqual({ changed: 1 });
    expect(await open()).toEqual(["Travel", "Travel"]);
    expect((await enrich()).updated).toBe(0);

    expect((await send("/api/rule/order", "PUT", { ids: [every.id, 2_000_000] })).status).toBe(404);
    await remove(small.id);
    await remove(every.id);
    // Back to what the user chose for this shop before.
    expect(await open()).toEqual(["Hobbies", "Hobbies"]);
  });

  it("renames, tags and matches on the amount and the account", async () => {
    const newTag = async (name: string) =>
      ((await (await send("/api/tag", "POST", { name })).json()) as { id: number }).id;
    const benefits = await newTag("Benefits");
    const own = await newTag("Checked with the letter");
    const [before] = await named("Zorgtoeslag");
    expect(before!.merchant).toBeNull();
    // A tag someone adds themselves is not the rule's to take off.
    const db = createDb();
    await db.insert(transactionTag).values({ transaction_id: before!.id, tag_id: own });

    const rule = await create({
      payee_enabled: true,
      payee_value: "zorgtoeslag",
      amount_enabled: true,
      amount_kind: "income",
      amount_compare: "eq",
      amount_value: 900,
      account_ids: [accountId],
      set_category_id: categoryId("Other Income"),
      rename_merchant: "Belastingdienst",
      tag_ids: [benefits],
    });
    expect(rule.changed).toBe(1);
    const [benefit] = await named("Zorgtoeslag");
    expect(benefit).toMatchObject({
      category_id: categoryId("Other Income"),
      category_source: "rule",
      merchant: { name: "Belastingdienst" },
    });
    expect(benefit!.tags.map((item) => item.id).toSorted()).toEqual([benefits, own].toSorted());
    expect((await enrich()).updated).toBe(0);

    // The rule only has to stop fitting for all of it to go back.
    const wrong = await send(`/api/rule/${rule.id}`, "PUT", { amount_value: 901 });
    expect(((await wrong.json()) as Saved).changed).toBe(1);
    const [undone] = await named("Zorgtoeslag");
    expect(undone).toMatchObject({ category_source: null, rule_id: null, merchant: null });
    expect(undone!.tags.map((item) => item.id)).toEqual([own]);
    expect((await enrich()).updated).toBe(0);

    await send(`/api/rule/${rule.id}`, "PUT", { amount_value: 900 });
    expect((await named("Zorgtoeslag"))[0]!.merchant?.name).toBe("Belastingdienst");
    await remove(rule.id);
    expect((await named("Zorgtoeslag"))[0]).toMatchObject({ merchant: null, category_id: null });
    // The name was only the rule's, so it goes with it.
    const merchants = (await (await authedFetch("/api/merchant", token)).json()) as {
      name: string;
    }[];
    expect(merchants.map((item) => item.name)).not.toContain("Belastingdienst");
  });

  it("gives a shop another name and still knows it by its own", async () => {
    const rename = await create({
      payee_enabled: true,
      payee_match: "exact",
      payee_value: "Albert Heijn",
      amount_enabled: true,
      amount_compare: "lt",
      amount_value: 5,
      rename_merchant: "AH to go",
    });
    const file = await create({
      payee_enabled: true,
      payee_match: "exact",
      payee_value: "albert heijn",
      set_category_id: categoryId("Travel"),
    });
    const small = async () =>
      (await named("Albert Heijn")).find((item) => item.amount === "-4.0000");
    // The second rule looks for the name the first one replaced, and finds it on every run.
    expect(await small()).toMatchObject({
      merchant: { name: "AH to go" },
      category_id: categoryId("Travel"),
    });
    expect((await enrich()).updated).toBe(0);
    expect((await enrich()).updated).toBe(0);

    await remove(rename.id);
    expect(await small()).toMatchObject({
      merchant: { name: "Albert Heijn" },
      category_id: categoryId("Travel"),
    });
    await remove(file.id);
    expect((await enrich()).updated).toBe(0);
  });

  it("makes a transfer of what is filed under Transfers", async () => {
    const [before] = await named("Naar mijn");
    expect(before!.kind).toBe("standard");
    const rule = await create({
      payee_enabled: true,
      payee_value: "beleggingen",
      set_category_id: categoryId("Transfers"),
    });
    expect((await named("Naar mijn"))[0]).toMatchObject({ kind: "transfer", rule_id: rule.id });
    expect((await enrich()).updated).toBe(0);
    await remove(rule.id);
    expect((await named("Naar mijn"))[0]).toMatchObject({ kind: "standard", category_id: null });
    expect((await enrich()).updated).toBe(0);
  });

  it("files a payment that is added by hand", async () => {
    const rule = await create({
      payee_enabled: true,
      payee_match: "exact",
      payee_value: "Huur",
      set_category_id: categoryId("Rent & Mortgage"),
    });
    const add = (description: string, category_id?: number) =>
      send("/api/transaction", "POST", {
        account_id: accountId,
        amount: "-800",
        currency: "EUR",
        timestamp: "2026-02-01T00:00:00.000Z",
        description,
        category_id,
      }).then((res) => res.json() as Promise<Item>);
    expect(await add("huur")).toMatchObject({
      category_id: categoryId("Rent & Mortgage"),
      rule_id: rule.id,
    });
    // Not the rule's, so it is worked out the way a bank's payment is.
    expect(await add("Huur februari")).toMatchObject({ rule_id: null });
    expect(await add("Huur", categoryId("Travel"))).toMatchObject({
      category_id: categoryId("Travel"),
      category_source: "user",
    });
    await remove(rule.id);
  });

  it("keeps rules to their owner", async () => {
    const rule = await create({
      payee_enabled: true,
      payee_value: "corner",
      set_category_id: categoryId("Drinks & Dining"),
    });
    expect((await send(`/api/rule/${rule.id}`, "PUT", { enabled: false }, otherToken)).status).toBe(
      404,
    );
    expect((await send(`/api/rule/${rule.id}`, "DELETE", undefined, otherToken)).status).toBe(404);
    const theirs = await send(
      "/api/rule",
      "POST",
      { payee_enabled: true, payee_value: "x", set_category_id: categoryId("Drinks & Dining") },
      otherToken,
    );
    expect(theirs.status).toBe(404);
    const account = await send("/api/rule", "POST", {
      account_ids: [2_000_000],
      set_category_id: categoryId("Drinks & Dining"),
    });
    expect(account.status).toBe(404);
    await remove(rule.id);
  });
});
