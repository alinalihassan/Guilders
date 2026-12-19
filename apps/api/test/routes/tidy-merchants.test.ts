import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { merchant } from "../../src/db/schema/merchants";
import { recurringDecision } from "../../src/db/schema/recurring";
import { transaction } from "../../src/db/schema/transactions";
import { createDb } from "../../src/lib/db";
import { enrichSyncedAccountTransactions } from "../../src/lib/enrich-transaction";
import { authedFetch, createTestUserWithAccount, resetTestDb, uniqueTestEmail } from "../helpers";

type Item = {
  description: string;
  kind: string;
  category_id: number | null;
  merchant: { id: number; name: string } | null;
};

describe("Names banks make up", () => {
  let token: string;
  let userId: string;
  let accountId: number;

  const enrich = async () =>
    (await (await authedFetch("/api/transaction/enrich", token, { method: "POST" })).json()) as {
      updated: number;
    };
  const items = async () =>
    (
      (await (await authedFetch("/api/transaction/search?limit=200", token)).json()) as {
        items: Item[];
      }
    ).items;
  /** As a sync of an earlier version left it. */
  const add = async (
    name: string,
    descriptions: string[],
    extra: Partial<typeof transaction.$inferInsert> = {},
  ) => {
    const db = createDb();
    const [shop] = await db.insert(merchant).values({ user_id: userId, name }).returning();
    await db.insert(transaction).values(
      descriptions.map((description, i) => ({
        account_id: accountId,
        merchant_id: shop!.id,
        amount: "-10.00",
        currency: "EUR",
        timestamp: new Date(Date.UTC(2026, 0, 1 + i, 12)),
        description,
        ...extra,
      })),
    );
    return shop!.id;
  };

  beforeAll(async () => {
    const mine = await createTestUserWithAccount({
      email: uniqueTestEmail("tidy"),
      account: { name: "Main" },
    });
    token = mine.token;
    userId = mine.userId;
    accountId = mine.accountId;
  });
  afterAll(resetTestDb);

  it("puts the spellings of one shop together, with what the user said about its bills", async () => {
    const most = await add("Uber * Eats", ["UBER   * EATS 1", "UBER   * EATS 2"]);
    const less = await add(".Uber Eats", [".UBER EATS NL"]);
    const db = createDb();
    await db
      .insert(recurringDecision)
      .values({ user_id: userId, key: `${less}:out:EUR`, status: "confirmed" });

    expect((await enrich()).updated).toBeGreaterThan(0);
    const names = (await items()).map((item) => item.merchant);
    expect(names.every((item) => item?.id === most && item.name === "Uber Eats")).toBe(true);
    const gone = await db.select().from(merchant).where(eq(merchant.id, less));
    expect(gone).toEqual([]);
    const [kept] = await db
      .select()
      .from(recurringDecision)
      .where(
        and(eq(recurringDecision.user_id, userId), eq(recurringDecision.key, `${most}:out:EUR`)),
      );
    expect(kept?.status).toBe("confirmed");
    expect((await enrich()).updated).toBe(0);
  });

  it("doesn't let one wrong guess for a shop confirm itself", async () => {
    const categories = (await (await authedFetch("/api/category", token)).json()) as {
      id: number;
      name: string;
    }[];
    const idOf = (name: string) => categories.find((item) => item.name === name)!.id;
    const wrong = { category_id: idOf("Household"), category_source: "history" as const };
    await add("Lidl Zuid", ["LIDL ZUID 1", "LIDL ZUID 2", "LIDL ZUID 3"], wrong);
    // Nothing better is known about this one, so it stays.
    await add("Vexlorn", ["VEXLORN 1", "VEXLORN 2"], wrong);
    await enrich();
    const found = await items();
    const by = (text: string) => found.find((item) => item.description === text)?.category_id;
    expect(by("LIDL ZUID 2")).toBe(idOf("Groceries"));
    expect(by("VEXLORN 2")).toBe(idOf("Household"));
    expect((await enrich()).updated).toBe(0);
  });

  it("lets the model try again once a name is readable", async () => {
    const asked = await add("Nyx*Quibblemonk", ["NYX*QUIBBLEMONK"], { category_source: "ai" });
    const same = await add("Zorblat", ["ZORBLAT"], { category_source: "ai" });
    await enrich();
    const rows = await createDb().select().from(transaction);
    const source = (id: number) => rows.find((row) => row.merchant_id === id)?.category_source;
    expect(source(asked)).toBeNull();
    expect(source(same)).toBe("ai");
  });

  it("leaves names the user typed and payments they reviewed alone", async () => {
    const typed = await add("My Corner B.V.", ["CRNR 12 AMSTERDAM"]);
    const reviewed = await add("Github, Inc.", ["GITHUB, INC. 1"], { reviewed_at: new Date() });
    await add("GitHub", ["GITHUB"]);
    await enrich();
    const found = await items();
    const by = (text: string) => found.find((item) => item.description === text)?.merchant;
    expect(by("CRNR 12 AMSTERDAM")).toMatchObject({ id: typed, name: "My Corner B.V." });
    expect(by("GITHUB, INC. 1")).toMatchObject({ id: reviewed, name: "Github, Inc." });
  });

  it("puts two together when one gets the other's name, and remembers it", async () => {
    const into = await add("Bakery", ["BAKERY"]);
    const from = await add("Brd Shp 12", ["BRD SHP"], { reviewed_at: new Date() });
    const res = await authedFetch(`/api/merchant/${from}`, token, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "bakery" }),
    });
    expect(await res.json()).toMatchObject({ id: into, name: "Bakery" });
    const list = (await (await authedFetch("/api/merchant", token)).json()) as {
      id: number;
      payments: number;
    }[];
    expect(list.some((item) => item.id === from)).toBe(false);
    expect(list.find((item) => item.id === into)?.payments).toBe(2);

    // The next one a sync brings in has the bank's name for it again.
    const [added] = await createDb()
      .insert(transaction)
      .values({
        account_id: accountId,
        amount: "-3.00",
        currency: "EUR",
        timestamp: new Date(Date.UTC(2026, 2, 1, 12)),
        description: "BRD SHP",
      })
      .returning();
    await enrichSyncedAccountTransactions(createDb(), userId, accountId, [], new Set([added!.id]));
    const [row] = await createDb().select().from(transaction).where(eq(transaction.id, added!.id));
    expect(row?.merchant_id).toBe(into);
  });

  it("calls wages a salary, also from a company you can spend money at", async () => {
    const res = await authedFetch("/api/category", token);
    const categories = (await res.json()) as { id: number; name: string }[];
    const travel = categories.find((item) => item.name === "Travel")!.id;
    await createDb()
      .insert(transaction)
      .values({
        account_id: accountId,
        amount: "3000.00",
        currency: "EUR",
        timestamp: new Date(Date.UTC(2026, 1, 25, 12)),
        description: "BOOKING.COM B.V., WAGE/SALARY 12",
        category_id: travel,
        category_source: "known",
      });
    await enrich();
    const wage = (await items()).find((item) => item.description.includes("WAGE"))!;
    expect(wage.kind).toBe("standard");
    expect(categories.find((item) => item.id === wage.category_id)?.name).toBe("Salary");
  });
});
