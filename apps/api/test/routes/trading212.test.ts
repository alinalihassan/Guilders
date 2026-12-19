import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { syncConnectionDataCron } from "../../src/cron/sync-connection-data";
import { currency } from "../../src/db/schema/currencies";
import { institutionConnection } from "../../src/db/schema/institution-connections";
import { provider } from "../../src/db/schema/providers";
import type { Trade } from "../../src/db/schema/trades";
import { createDb } from "../../src/lib/db";
import type { Performance } from "../../src/lib/performance";
import { openSecret } from "../../src/lib/secrets";
import { syncConnectionData } from "../../src/lib/sync-connection-data";
import { syncConnection } from "../../src/lib/sync-jobs";
import { symbolFromTicker } from "../../src/providers/trading212/map";
import type { InstitutionConnection } from "../../src/routes/institution-connection/types";
import { authedFetch, resetTestDb, signUpTestUser, uniqueTestEmail } from "../helpers";

const apple = { ticker: "AAPL_US_EQ", name: "Apple", isin: "US0378331005", currency: "USD" };
const fund = { ticker: "VUSAl_EQ", name: "S&P 500", isin: "IE00B3XXRP09", currency: "GBP" };
const position = (instrument: typeof apple, quantity: number, value: number, cost: number) => ({
  instrument,
  quantity,
  walletImpact: { currency: "EUR", currentValue: value, totalCost: cost },
});

let summary = {
  id: 77,
  currency: "EUR",
  totalValue: 1000,
  cash: { availableToTrade: 100, inPies: 0, reservedForOrders: 0 },
  investments: { currentValue: 900, totalCost: 700 },
};
let positions = [position(apple, 2, 400, 300), position(fund, 5, 500, 400)];
let dividends: object[] = [];
let orders: object[] | null = null;
let ordersStatus = 403;
/** Deposits, 50 a page. Null for a key that may not read them. */
let deposits: number | null = null;
let depositPages: number[] = [];
const order = (id: number, side: "BUY" | "SELL", quantity: number, net: number, more = {}) => ({
  order: { id, side, ticker: "AAPL_US_EQ", instrument: apple },
  fill: {
    id,
    filledAt: `2025-0${id}-01T10:00:00Z`,
    quantity: side === "SELL" ? -quantity : quantity,
    type: "TRADE",
    walletImpact: {
      currency: "EUR",
      netValue: net,
      taxes: [{ name: "TRANSACTION_FEE", currency: "EUR", quantity: -0.5 }],
      ...more,
    },
  },
});
let status = 200;

const realFetch = globalThis.fetch;
const broker = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname.endsWith("finance.yahoo.com")) {
    return Response.json({ quotes: [{ symbol: "AAPL", quoteType: "EQUITY" }] });
  }
  if (url.hostname !== "live.trading212.com") return realFetch(input, init);
  const auth = new Headers(init?.headers).get("authorization");
  if (status !== 200 || auth !== `Basic ${btoa("my-api-key:my-api-secret")}`) {
    return new Response(null, { status: status === 200 ? 401 : status });
  }
  if (url.pathname.endsWith("/summary")) return Response.json(summary);
  if (url.pathname.endsWith("/positions")) return Response.json(positions);
  if (url.pathname.endsWith("/dividends")) return Response.json({ items: dividends });
  if (url.pathname.endsWith("/orders")) {
    return orders ? Response.json({ items: orders }) : new Response(null, { status: ordersStatus });
  }
  if (url.pathname.endsWith("/transactions") && deposits != null) {
    const start = Number(url.searchParams.get("cursor") ?? 0);
    depositPages.push(start / 50);
    const items = Array.from({ length: Math.min(50, deposits - start) }, (_, index) => ({
      amount: 1,
      currency: "EUR",
      dateTime: new Date(Date.UTC(2026, 0, 1) - (start + index) * 3_600_000).toISOString(),
      reference: `m${deposits! - start - index}`,
      type: "DEPOSIT",
    }));
    const next = start + 50 < deposits ? `limit=50&cursor=${start + 50}` : null;
    return Response.json({ items, nextPagePath: next });
  }
  return new Response(null, { status: 403 });
});

describe("Trading 212", () => {
  let token: string;
  let userId: string;

  const post = (path: string, body: unknown) =>
    authedFetch(`/api/connections/${path}`, token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const connect = (secret = "my-api-secret") =>
    post("api-key", { provider_id: "5", api_key: "my-api-key", api_secret: secret });
  const accounts = async () => {
    const db = createDb();
    return db.query.account.findMany({
      where: { user_id: userId, institution_connection_id: { isNotNull: true } },
      orderBy: { id: "asc" },
    });
  };

  beforeAll(async () => {
    await resetTestDb();
    ({ token, userId } = await signUpTestUser(uniqueTestEmail("t212")));
    const db = createDb();
    await db.insert(currency).values({ code: "EUR", name: "Euro" }).onConflictDoNothing();
    await db
      .insert(provider)
      .values({ id: 5, name: "Trading212", logo_url: "https://example.com/logo.png" })
      .onConflictDoNothing();
    vi.stubGlobal("fetch", broker);
  });
  afterEach(() => {
    status = 200;
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("names the exchange the way price history does", () => {
    expect(symbolFromTicker("AAPL_US_EQ")).toBe("AAPL");
    expect(symbolFromTicker("BRK_B_US_EQ")).toBe("BRK-B");
    expect(symbolFromTicker("VUSAl_EQ")).toBe("VUSA.L");
    expect(symbolFromTicker("ASMLa_EQ")).toBe("ASML.AS");
    expect(symbolFromTicker("SHOP_CA_EQ")).toBe("SHOP.TO");
    expect(symbolFromTicker("SOMETHING")).toBeNull();
  });

  it("saves nothing for a wrong key", async () => {
    const res = await connect("not-the-secret");
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain("doesn't recognise");
    expect(await createDb().query.providerConnection.findMany()).toHaveLength(0);
  });

  it("brings in the portfolio, and keeps the key to itself", async () => {
    dividends = [
      {
        amount: 1.5,
        currency: "EUR",
        paidOn: "2026-12-01T10:00:00Z",
        reference: "d1",
        ticker: "AAPL_US_EQ",
        instrument: apple,
      },
    ];
    expect((await connect()).status).toBe(200);

    const rows = await accounts();
    const parent = rows.find((row) => row.parent == null)!;
    expect(parent).toMatchObject({ name: "Trading 212", value: "1000.0000", cost: "800.0000" });
    expect(rows.filter((row) => row.parent === parent.id)).toHaveLength(3);
    expect(rows.find((row) => row.name === "Cash")?.value).toBe("100.0000");
    expect(rows.find((row) => row.name === "Apple")).toMatchObject({
      ticker: "AAPL",
      value: "400.0000",
    });

    const found = await createDb().query.transaction.findMany({
      where: { account_id: parent.id },
      with: { category: true },
    });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ kind: "standard", merchant_id: null });
    expect(found[0]!.category?.name).toBe("Investments");
    expect(found[0]!.image).toContain(apple.isin);

    const stored = await createDb().query.providerConnection.findFirst();
    expect(stored!.secret).not.toContain("my-api");
    expect(await openSecret(stored!.secret!)).toBe("my-api-key:my-api-secret");
    for (const path of ["provider-connection", "institution-connection"]) {
      const body = await (await authedFetch(`/api/${path}`, token)).text();
      expect(body).toContain("provider_id");
      expect(body).not.toContain("secret");
    }
  });

  it("follows what was bought and sold, without starting over", async () => {
    const before = await accounts();
    positions = [position(apple, 3, 650, 450)];
    summary = {
      ...summary,
      totalValue: 650,
      investments: { currentValue: 650, totalCost: 450 },
    };
    const connection = await createDb().query.institutionConnection.findFirst();
    const sync = () =>
      syncConnectionData({
        providerName: "Trading212",
        userId,
        institutionConnectionId: connection!.id,
      });
    await sync();
    await sync();

    const after = await accounts();
    expect(after.map((row) => row.name).toSorted()).toEqual(["Apple", "Trading 212"]);
    const idOf = (rows: typeof after) => rows.find((row) => row.name === "Apple")!.id;
    expect(idOf(after)).toBe(idOf(before));
    expect(
      await createDb().query.transaction.findMany({ where: { account_id: after[0]!.id } }),
    ).toHaveLength(1);
  });

  it("brings in purchases and sales once, and works out what they earned", async () => {
    const connection = () => createDb().query.institutionConnection.findFirst();
    const job = {
      providerName: "Trading212" as const,
      userId,
      institutionConnectionId: (await connection())!.id,
    };
    orders = [
      order(3, "SELL", 1, 180, { realisedProfitLoss: 30 }),
      { order: { id: 9, side: "BUY", ticker: "AAPL_US_EQ" } },
      order(2, "BUY", 4, 600),
    ];
    expect(await syncConnection(job)).toEqual({ status: "done" });
    expect(await syncConnection(job)).toEqual({ status: "done" });

    const parent = (await accounts()).find((row) => row.parent == null)!;
    const trades = (await (
      await authedFetch(`/api/account/${parent.id}/trade`, token)
    ).json()) as Trade[];
    expect(trades.map((item) => [Number(item.units), Number(item.amount)])).toEqual([
      [-1, 180],
      [4, 600],
    ]);
    const apples = (await accounts()).find((row) => row.name === "Apple")!;
    expect(trades.every((item) => item.holding_id === apples.id)).toBe(true);
    expect(trades[0]!.image).toContain(apple.isin);
    expect((await connection())!.last_synced_at).toBeInstanceOf(Date);

    const earned = (await (
      await authedFetch(`/api/account/${parent.id}/performance`, token)
    ).json()) as Performance;
    // 650 now for 450, 30 from the sale and 1.50 in dividends.
    expect(earned).toMatchObject({
      unrealized_gain: "200.0000",
      realized_gain: "30.0000",
      dividends: "1.5000",
      fees: "1.0000",
      total_gain: "231.5000",
    });
    expect(earned.annual_return).toBeGreaterThan(0);
    expect(earned.earned.at(-1)!.value).toBe(31.5);
    expect(earned.positions.find((item) => item.account_id === apples.id)).toMatchObject({
      trades: 2,
      bought: "600.0000",
      image: trades[0]!.image,
    });
    const removed = await authedFetch(`/api/account/trade/${trades[0]!.id}`, token, {
      method: "DELETE",
    });
    expect(removed.status).toBe(409);
    orders = null;
  });

  it("reads a long history to its start, and only what is new after that", async () => {
    const db = createDb();
    const connection = () => db.query.institutionConnection.findFirst();
    const job = {
      providerName: "Trading212" as const,
      userId,
      institutionConnectionId: (await connection())!.id,
    };
    const parent = (await accounts()).find((row) => row.parent == null)!;
    const saved = async () =>
      (await db.query.transaction.findMany({ where: { account_id: parent.id } })).filter((row) =>
        row.provider_transaction_id?.startsWith("movement:"),
      ).length;

    deposits = 981;
    const send = vi.spyOn(env.WEBHOOK_QUEUE, "sendBatch");
    expect((await connect()).status).toBe(200);
    expect(await saved()).toBe(750);
    expect(await connection()).toMatchObject({ sync_status: "queued", history_complete: false });
    expect(send).toHaveBeenCalledOnce();
    send.mockRestore();

    expect(await syncConnection(job)).toEqual({ status: "done" });
    expect(await saved()).toBe(981);
    expect((await connection())!.history_complete).toBe(true);

    deposits = 984;
    depositPages = [];
    expect(await syncConnection(job)).toEqual({ status: "done" });
    expect(await saved()).toBe(984);
    expect(depositPages).toEqual([0, 1]);
    deposits = null;
  });

  it("shows how the last update went, also when half of it worked", async () => {
    const connection = async () => {
      const res = await authedFetch("/api/institution-connection", token);
      return ((await res.json()) as InstitutionConnection[])[0]!;
    };
    const job = {
      providerName: "Trading212" as const,
      userId,
      institutionConnectionId: (await connection()).id,
    };
    ordersStatus = 500;
    expect((await syncConnection(job)).status).toBe("failed");
    expect(await connection()).toMatchObject({
      sync_status: "failed",
      sync_error: expect.stringContaining("Balances are up to date"),
    });
    ordersStatus = 403;

    const db = createDb();
    const set = (fields: object) => db.update(institutionConnection).set(fields);
    await set({ sync_status: "running", sync_changed_at: new Date() });
    expect((await syncConnection(job)).status).toBe("skipped");
    // That one never finished.
    await set({ sync_changed_at: new Date(Date.now() - 60 * 60 * 1000) });
    expect((await syncConnection(job)).status).toBe("done");
    expect(await connection()).toMatchObject({ sync_status: "done", sync_error: null });

    const sync = (as: string, id: number) =>
      authedFetch(`/api/institution-connection/${id}/sync`, as, { method: "POST" });
    expect((await sync(token, job.institutionConnectionId)).status).toBe(200);
    expect((await connection()).sync_status).toBe("queued");
    const other = await signUpTestUser(uniqueTestEmail("t212-other"));
    expect((await sync(other.token, job.institutionConnectionId)).status).toBe(404);
  });

  it("gives every connection its own job", async () => {
    const send = vi.spyOn(env.WEBHOOK_QUEUE, "sendBatch");
    await syncConnectionDataCron();
    expect(send).toHaveBeenCalledOnce();
    expect([...send.mock.calls[0]![0]]).toMatchObject([
      { body: { source: "connection-sync", payload: { providerName: "Trading212", userId } } },
    ]);
    send.mockRestore();
  });

  it("says when the key stopped working", async () => {
    const connection = () => createDb().query.institutionConnection.findFirst();
    const params = {
      providerName: "Trading212" as const,
      userId,
      institutionConnectionId: (await connection())!.id,
    };
    status = 401;
    await expect(syncConnectionData(params)).rejects.toThrow("doesn't recognise");
    expect((await connection())!.broken).toBe(true);
    status = 200;
    expect((await connect()).status).toBe(200);
    expect((await connection())!.broken).toBe(false);
  });

  it("won't mix two accounts up", async () => {
    summary = { ...summary, id: 78 };
    const res = await connect();
    expect(((await res.json()) as { error: string }).error).toContain(
      "another Trading 212 account",
    );
  });
});
