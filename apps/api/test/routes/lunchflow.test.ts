import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { currency } from "../../src/db/schema/currencies";
import { provider } from "../../src/db/schema/providers";
import { transaction } from "../../src/db/schema/transactions";
import { createDb } from "../../src/lib/db";
import { syncConnectionData } from "../../src/lib/sync-connection-data";
import { connectLunchFlow } from "../../src/providers/lunchflow/connect";
import { resetTestDb, signUpTestUser, uniqueTestEmail } from "../helpers";

let balance: () => Response;
let payments: object[] = [];
let name = "Checking";
const keys = new Set<string>();
const realFetch = globalThis.fetch;
const service = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (!url.hostname.includes("lunchflow")) return realFetch(input, init);
  if (url.pathname.endsWith("/balance")) return balance();
  if (url.pathname.endsWith("/transactions")) {
    keys.add(new Headers(init?.headers).get("x-api-key")!);
    return Response.json({ transactions: payments });
  }
  return Response.json({
    accounts: [{ id: 1, name, institution_name: "A Bank", currency: "EUR" }],
  });
});

async function syncAccount(userId: string) {
  const account = await createDb().query.account.findFirst({ where: { user_id: userId } });
  return syncConnectionData({
    providerName: "LunchFlow",
    userId,
    institutionConnectionId: account!.institution_connection_id!,
  });
}

describe("Lunch Flow", () => {
  let userId: string;

  beforeAll(async () => {
    await resetTestDb();
    ({ userId } = await signUpTestUser(uniqueTestEmail("lunchflow")));
    const db = createDb();
    await db
      .insert(currency)
      .values([
        { code: "EUR", name: "Euro" },
        { code: "USD", name: "US Dollar" },
      ])
      .onConflictDoNothing();
    await db
      .insert(provider)
      .values({ id: 4, name: "LunchFlow", logo_url: "https://example.com/logo.png" })
      .onConflictDoNothing();
    vi.stubGlobal("fetch", service);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the last balance when a new one can't be read", async () => {
    const connect = async () => {
      await connectLunchFlow({ userId, providerId: 4, apiKey: "key", fallbackLogoUrl: "" });
      const rows = await createDb().query.account.findMany({ where: { user_id: userId } });
      expect(rows).toHaveLength(1);
      return rows[0]!.value;
    };
    balance = () => Response.json({ balance: { amount: 250, currency: "EUR" } });
    expect(await connect()).toBe("250.0000");
    balance = () => new Response(null, { status: 500 });
    expect(await connect()).toBe("250.0000");
    balance = () => Response.json({ balance: { amount: 0, currency: "EUR" } });
    expect(await connect()).toBe("0.0000");
  });

  it("keeps two people with the same account apart", async () => {
    const payment = { id: "t1", amount: -4, date: "2026-12-01", description: "Corner Coffee" };
    payments = [payment];
    const other = await signUpTestUser(uniqueTestEmail("lunchflow-other"));
    const account = async (user_id: string) =>
      (await createDb().query.account.findFirst({
        where: { user_id },
        with: { transactions: true },
      }))!;
    keys.clear();
    for (let i = 0; i < 2; i++) {
      await connectLunchFlow({
        userId: other.userId,
        providerId: 4,
        apiKey: "other-key",
        fallbackLogoUrl: "",
      });
    }
    expect([...keys]).toEqual(["other-key"]);
    expect((await account(other.userId)).transactions).toHaveLength(1);
    expect((await account(userId)).transactions).toHaveLength(0);
  });

  it("adds a payment once when two syncs overlap", async () => {
    const account = () =>
      createDb().query.account.findFirst({
        where: { user_id: userId },
        with: { transactions: true },
      });
    const sync = () => syncAccount(userId);
    await Promise.all([sync(), sync()]);
    expect((await account())!.transactions).toHaveLength(1);
  });

  it("looks again when the bank words a payment differently", async () => {
    const db = createDb();
    const account = (await db.query.account.findFirst({
      where: { user_id: userId },
      with: { transactions: true },
    }))!;
    const before = account.transactions[0]!;
    const travel = (await db.query.category.findFirst({
      where: { user_id: userId, name: "Travel" },
    }))!;
    await db
      .update(transaction)
      .set({ category_id: travel.id, category_source: "rule" })
      .where(eq(transaction.id, before.id));
    payments = [{ id: "t1", amount: -4, date: "2026-12-01", description: "Albert Heijn 1523" }];
    await syncAccount(userId);
    const after = (await db.query.transaction.findFirst({
      where: { id: before.id },
      with: { category: true },
    }))!;
    expect(after.description).toBe("Albert Heijn 1523");
    expect(after.category?.name).toBe("Groceries");
  });

  it("keeps a debt a debt on a refresh", async () => {
    const borrower = await signUpTestUser(uniqueTestEmail("lunchflow-card"));
    name = "Visa credit card";
    balance = () => Response.json({ balance: { amount: 80, currency: "EUR" } });
    await connectLunchFlow({
      userId: borrower.userId,
      providerId: 4,
      apiKey: "card-key",
      fallbackLogoUrl: "",
    });
    const account = () =>
      createDb().query.account.findFirst({ where: { user_id: borrower.userId } });
    expect(await account()).toMatchObject({ type: "liability", value: "-80.0000" });
    await syncAccount(borrower.userId);
    expect((await account())!.value).toBe("-80.0000");
  });
});
