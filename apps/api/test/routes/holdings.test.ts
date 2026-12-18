import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createDb } from "../../src/lib/db";
import { refreshHoldingPrices } from "../../src/lib/holdings";
import { authedFetch, createTestUserWithAccount, resetTestDb, uniqueTestEmail } from "../helpers";

type Account = { id: number; value: string; cost: string | null; parent: number | null };

const prices: Record<string, { price: number; currency: string; type: string; name: string }> = {
  AAPL: { price: 200, currency: "EUR", type: "EQUITY", name: "Apple Inc." },
  "SHEL.L": { price: 2500, currency: "GBp", type: "EQUITY", name: "Shell plc" },
  "BTC-EUR": { price: 50_000, currency: "EUR", type: "CRYPTOCURRENCY", name: "Bitcoin EUR" },
};

const realFetch = globalThis.fetch;
const market = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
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
});
