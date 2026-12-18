import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { currency } from "../../src/db/schema/currencies";
import { provider } from "../../src/db/schema/providers";
import { createDb } from "../../src/lib/db";
import { openSecret } from "../../src/lib/secrets";
import { syncConnectionData } from "../../src/lib/sync-connection-data";
import { symbolFromTicker } from "../../src/providers/trading212/map";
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
  // Deposits are a permission this key doesn't have.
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
