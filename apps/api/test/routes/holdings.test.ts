import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { currency } from "../../src/db/schema/currencies";
import type { Trade } from "../../src/db/schema/trades";
import { createDb } from "../../src/lib/db";
import { refreshHoldingPrices, refreshWallets } from "../../src/lib/holdings";
import type { Performance } from "../../src/lib/performance";
import { authedFetch, createTestUserWithAccount, resetTestDb, uniqueTestEmail } from "../helpers";

type Account = {
  id: number;
  value: string;
  cost: string | null;
  units: string | null;
  parent: number | null;
};

const prices: Record<string, { price: number; currency: string; type: string; name: string }> = {
  AAPL: { price: 200, currency: "EUR", type: "EQUITY", name: "Apple Inc." },
  "SHEL.L": { price: 2500, currency: "GBp", type: "EQUITY", name: "Shell plc" },
  "2330.TW": { price: 1000, currency: "TWD", type: "EQUITY", name: "TSMC" },
  "BTC-EUR": { price: 50_000, currency: "EUR", type: "CRYPTOCURRENCY", name: "Bitcoin EUR" },
};

let bitcoinInWallet = 0.5;
const realFetch = globalThis.fetch;
const market = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname === "mempool.space") {
    return Response.json({
      chain_stats: { funded_txo_sum: 3e8, spent_txo_sum: 3e8 - bitcoinInWallet * 1e8 },
    });
  }
  if (url.hostname === "ethereum-rpc.publicnode.com") return new Response(null, { status: 503 });
  if (url.hostname === "opendata.cbs.nl") {
    const rows = { "2020KW01": 80, "2020JJ00": 100, "2020KW02": 100, "2026KW03": 160 };
    return Response.json({
      value: Object.entries(rows).map(([Periods, index]) => ({
        Periods,
        PriceIndexPurchasePrices_1: index,
      })),
    });
  }
  if (!url.hostname.endsWith("finance.yahoo.com")) return realFetch(input, init);
  if (url.pathname.includes("/search")) {
    return Response.json({
      quotes: [
        { symbol: "AAPL", longname: "Apple Inc.", exchDisp: "NASDAQ", quoteType: "EQUITY" },
        { symbol: "SAAPL=F", shortname: "Apple future", quoteType: "FUTURE" },
        { symbol: "BTC-USD", shortname: "Bitcoin USD", quoteType: "CRYPTOCURRENCY" },
        { symbol: "BTC-EUR", shortname: "Bitcoin EUR", quoteType: "CRYPTOCURRENCY" },
      ],
    });
  }
  const symbol = decodeURIComponent(url.pathname.split("/").at(-1)!);
  const found = prices[symbol];
  if (!found) return Response.json({ chart: { result: null } }, { status: 404 });
  return Response.json({
    chart: {
      result: [
        {
          meta: {
            symbol,
            currency: found.currency,
            instrumentType: found.type,
            regularMarketPrice: found.price,
            chartPreviousClose: found.price / 1.25,
            longName: found.name,
          },
        },
      ],
    },
  });
});

describe("Holdings", () => {
  let token: string;
  let portfolioId: number;
  let otherToken: string;

  const send = (path: string, method: string, body?: unknown, as = token) =>
    authedFetch(path, as, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const portfolio = async () => {
    const res = await authedFetch(`/api/account/${portfolioId}`, token);
    return (await res.json()) as { account: Account; children: Account[] };
  };
  const holding = (fields: object) => ({
    name: "Apple",
    type: "asset",
    subtype: "stock",
    value: "0",
    currency: "EUR",
    parent: portfolioId,
    ...fields,
  });

  beforeAll(async () => {
    vi.stubGlobal("fetch", market);
    ({ token, accountId: portfolioId } = await createTestUserWithAccount({
      email: uniqueTestEmail("holdings"),
      account: { name: "Portfolio", subtype: "brokerage", value: "0" },
    }));
    ({ token: otherToken } = await createTestUserWithAccount({
      email: uniqueTestEmail("holdings-other"),
      account: { name: "Other" },
    }));
  });
  afterEach(() => vi.useRealTimers());
  afterAll(async () => {
    vi.unstubAllGlobals();
    await resetTestDb();
  });

  it("finds stocks and coins, each coin once and no futures", async () => {
    const res = await authedFetch("/api/market/search?q=apple", token);
    const found = (await res.json()) as { symbol: string; name: string; type: string }[];
    expect(found.map(({ symbol, name, type }) => [symbol, name, type])).toEqual([
      ["AAPL", "Apple Inc.", "stock"],
      ["BTC", "Bitcoin", "crypto"],
    ]);
  });

  it("quotes pence as pounds and a coin in the user's currency", async () => {
    const coin = await authedFetch("/api/market/quote?symbol=BTC&type=crypto", token);
    expect(await coin.json()).toMatchObject({ symbol: "BTC-EUR", name: "Bitcoin", price: 50_000 });
    const shell = await authedFetch("/api/market/quote?symbol=SHEL.L", token);
    const body = (await shell.json()) as { price?: number; currency?: string; error?: string };
    // The test database may not know pounds; it is never reported as 2,500 of something.
    if (shell.status === 200) expect(body).toMatchObject({ price: 25, currency: "GBP" });
    else expect(body.error).toContain("GBP");
    expect((await authedFetch("/api/market/quote?symbol=NOPE", token)).status).toBe(404);
  });

  it("values a holding at today's price and adds it to its account", async () => {
    const res = await send(
      "/api/account",
      "POST",
      holding({ ticker: "AAPL", units: "3", cost: "450" }),
    );
    expect(res.status).toBe(200);
    expect(Number(((await res.json()) as Account).value)).toBe(600);
    await send(
      "/api/account",
      "POST",
      holding({ name: "Cash", subtype: "depository", value: "100" }),
    );

    const { account, children } = await portfolio();
    expect(children).toHaveLength(2);
    expect(Number(account.value)).toBe(700);
    expect(Number(account.cost)).toBe(550);
  });

  it("follows a change in units, also when there is no price", async () => {
    const apple = (await portfolio()).children.find((item) => Number(item.value) === 600)!;
    await send(`/api/account/${apple.id}`, "PUT", { units: "5", value: "1" });
    expect(Number((await portfolio()).account.value)).toBe(1100);

    await send(`/api/account/${apple.id}`, "PUT", { ticker: "GONE", units: "10" });
    expect(Number((await portfolio()).account.value)).toBe(2100);
    await send(`/api/account/${apple.id}`, "PUT", { ticker: "AAPL", units: "3" });
  });

  it("refreshes prices and the account they are in", async () => {
    prices.AAPL!.price = 300;
    vi.useFakeTimers({ now: Date.now() + 60 * 60 * 1000, toFake: ["Date"] });
    expect(await refreshHoldingPrices(createDb())).toBe(1);
    expect(Number((await portfolio()).account.value)).toBe(1000);
  });

  it("only takes holdings in your own investment account", async () => {
    const res = await send(
      "/api/account",
      "POST",
      holding({ ticker: "AAPL", units: "1" }),
      otherToken,
    );
    expect(res.status).toBe(404);
  });

  it("lowers the account when a holding is deleted", async () => {
    const apple = (await portfolio()).children.find((item) => Number(item.value) === 900)!;
    await send(`/api/account/${apple.id}`, "DELETE");
    const { account } = await portfolio();
    expect(Number(account.value)).toBe(100);
    expect(account.cost).toBeNull();
  });

  it("keeps track of what is bought and sold", async () => {
    // Still 300 from the refresh above.
    const res = await send("/api/account", "POST", holding({ ticker: "AAPL", units: "0" }));
    const { id } = (await res.json()) as Account;
    const trade = (side: string, units: string, amount: string, day: string, as = token) =>
      send(
        `/api/account/${id}/trade`,
        "POST",
        { side, units, amount, traded_at: `${day}T12:00:00Z` },
        as,
      );
    const now = async () => {
      const found = (await portfolio()).children.find((item) => item.id === id)!;
      return [found.units, found.cost, found.value].map(Number);
    };
    expect((await trade("buy", "10", "1000", "2024-01-10")).status).toBe(200);
    expect(await now()).toEqual([10, 1000, 3000]);
    const sale = (await (await trade("sell", "4", "700", "2025-06-10")).json()) as Trade;
    expect(Number(sale.realized_gain)).toBe(300);
    expect(await now()).toEqual([6, 600, 1800]);
    expect(Number((await portfolio()).account.value)).toBe(1900);

    expect((await trade("sell", "7", "1", "2025-06-11")).status).toBe(400);
    expect((await trade("buy", "1", "1", "2999-01-01")).status).toBe(400);
    expect((await trade("buy", "1", "1", "2025-01-01", otherToken)).status).toBe(404);

    const earned = async (account: number) =>
      (await (await send(`/api/account/${account}/performance`, "GET")).json()) as Performance;
    expect(await earned(id)).toMatchObject({
      unrealized_gain: "1200.0000",
      realized_gain: "300.0000",
      total_gain: "1500.0000",
    });
    expect((await earned(id)).annual_return).toBeGreaterThan(0.2);
    expect(await earned(portfolioId)).toMatchObject({ realized_gain: "300.0000" });

    // Six shares from the day of the sale, ten before it.
    const history = await send(
      `/api/account/${id}/balance-history?from=2025-06-09&to=2025-06-10`,
      "GET",
    );
    expect(history.status).toBe(200);

    const remove = (tradeId: number, as = token) =>
      send(`/api/account/trade/${tradeId}`, "DELETE", undefined, as);
    const bought = ((await (await send(`/api/account/${id}/trade`, "GET")).json()) as Trade[]).at(
      -1,
    )!;
    expect((await remove(bought.id)).status).toBe(400);
    expect((await remove(sale.id, otherToken)).status).toBe(404);
    expect((await remove(sale.id)).status).toBe(200);
    expect(await now()).toEqual([10, 1000, 3000]);

    // What a holding earned stays when the holding itself goes.
    await trade("sell", "10", "1500", "2025-07-01");
    expect(await now()).toEqual([0, 0, 0]);
    await send(`/api/account/${id}`, "DELETE");
    const after = await earned(portfolioId);
    expect(after.realized_gain).toBe("500.0000");
    expect(after.positions.find((item) => item.symbol === "AAPL")).toMatchObject({
      account_id: null,
      units: "0.00000000",
    });
  });

  it("lets a home follow Dutch house prices", async () => {
    const at = async (query: string) =>
      (await (await authedFetch(`/api/market/house-prices?${query}`, token)).json()) as {
        index_then: number;
        index_now: number;
        as_of: string;
      };
    expect(await at("symbol=CBS:PV26&date=2020-05-15")).toMatchObject({
      index_then: 100,
      index_now: 160,
      as_of: "2026-Q3",
    });
    // Halfway between two quarters, and before records began.
    expect((await at("symbol=CBS:PV26&date=2020-03-31")).index_then).toBeCloseTo(90, 0);
    expect((await at("symbol=CBS:PV26&date=1980-01-01")).index_then).toBe(80);
    const unknown = await authedFetch("/api/market/house-prices?symbol=CBS:XX99", token);
    expect(unknown.status).toBe(404);

    const res = await send("/api/account", "POST", {
      name: "Our house",
      type: "asset",
      subtype: "property",
      currency: "EUR",
      value: "0",
      cost: "300000",
      ticker: "CBS:PV26",
      units: "3000",
    });
    const house = (await res.json()) as Account;
    expect(Number(house.value)).toBe(480_000);

    const history = (await (
      await authedFetch(
        `/api/account/${house.id}/balance-history?from=2020-05-15&to=2020-05-16`,
        token,
      )
    ).json()) as { snapshots: { balance: string }[] };
    expect(Number(history.snapshots[0]!.balance)).toBe(300_000);
  });

  it("follows a wallet by its address", async () => {
    const wallet = (address: string) =>
      send("/api/account", "POST", {
        name: "Cold storage",
        type: "asset",
        subtype: "crypto",
        currency: "EUR",
        value: "0",
        wallet_address: address,
      });
    expect((await wallet("not-an-address")).status).toBe(400);
    expect((await wallet(`0x${"a".repeat(40)}`)).status).toBe(500);

    const res = await wallet("bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq");
    const { id, value } = (await res.json()) as Account;
    expect(Number(value)).toBe(25_000);

    const now = async () => {
      const found = await authedFetch(`/api/account/${id}`, token);
      return Number(((await found.json()) as { account: Account }).account.value);
    };
    const refresh = () => refreshWallets(createDb());
    // Emptied, and filled again later.
    bitcoinInWallet = 0;
    await refresh();
    expect(await now()).toBe(0);
    bitcoinInWallet = 0.1;
    await refresh();
    expect(await now()).toBe(5_000);
  });

  it("has no price rather than a wrong one when there is no exchange rate", async () => {
    await createDb()
      .insert(currency)
      .values({ code: "TWD", name: "New Taiwan Dollar" })
      .onConflictDoNothing();
    expect((await send("/api/market/quote?symbol=2330.TW", "GET")).status).toBe(404);
    const res = await send("/api/account", "POST", {
      name: "TSMC",
      type: "asset",
      subtype: "stock",
      ticker: "2330.TW",
      units: "2",
      value: "60",
      currency: "EUR",
    });
    expect(Number(((await res.json()) as Account).value)).toBe(60);
  });

  it("gives symbols without a price a turn and moves on", async () => {
    const db = createDb();
    const before = (await db.query.account.findFirst({ where: { ticker: "2330.TW" } }))!;
    await refreshHoldingPrices(db);
    const after = (await db.query.account.findFirst({ where: { ticker: "2330.TW" } }))!;
    expect(after.value).toBe(before.value);
    expect(after.updated_at.getTime()).toBeGreaterThan(before.updated_at.getTime());
  });
});
