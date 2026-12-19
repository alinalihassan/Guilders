import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { syncExchangeRates } from "../../src/cron/sync-exchange-rates";
import { currency } from "../../src/db/schema/currencies";
import { rate } from "../../src/db/schema/rates";
import { createDb } from "../../src/lib/db";
import { authedFetch, resetTestDb, selfFetch, signUpTestUser, uniqueTestEmail } from "../helpers";

describe("Rate routes", () => {
  let token: string;

  beforeAll(async () => {
    const result = await signUpTestUser(uniqueTestEmail("rate"));
    token = result.token;

    const db = createDb();
    await db
      .insert(currency)
      .values([
        { code: "AED", name: "United Arab Emirates Dirham" },
        { code: "SAR", name: "Saudi Riyal" },
      ])
      .onConflictDoNothing();
    await db
      .insert(rate)
      .values([
        { currency_code: "USD", date: "2026-03-01", rate: "1.08500000" },
        { currency_code: "GBP", date: "2026-03-01", rate: "0.83200000" },
        { currency_code: "USD", date: "2026-03-02", rate: "1.09000000" },
        { currency_code: "GBP", date: "2026-03-02", rate: "0.83500000" },
      ])
      .onConflictDoNothing();
  });

  afterAll(async () => {
    await resetTestDb();
  });

  it("GET /api/rate without auth returns 401", async () => {
    const res = await selfFetch("/api/rate");
    expect(res.status).toBe(401);
  });

  it("GET /api/rate returns latest rates (default base EUR)", async () => {
    const res = await authedFetch("/api/rate", token);
    expect(res.status).toBe(200);

    const body = (await res.json()) as { currency_code: string; rate: string }[];
    expect(body.length).toBeGreaterThanOrEqual(2);

    const usd = body.find((r) => r.currency_code === "USD");
    expect(usd).toBeDefined();
  });

  it("GET /api/rate?date=2026-03-01 returns rates for that date", async () => {
    const res = await authedFetch("/api/rate?date=2026-03-01", token);
    expect(res.status).toBe(200);

    const body = (await res.json()) as { currency_code: string; rate: string }[];
    const usd = body.find((r) => r.currency_code === "USD");
    expect(usd).toBeDefined();
    expect(usd!.rate).toBe("1.08500000");
  });

  it("GET /api/rate?base=USD converts rates", async () => {
    const res = await authedFetch("/api/rate?base=USD", token);
    expect(res.status).toBe(200);

    const body = (await res.json()) as { currency_code: string; rate: string }[];
    const usd = body.find((r) => r.currency_code === "USD");
    expect(parseFloat(usd!.rate)).toBeCloseTo(1.0, 5);
  });

  it("GET /api/rate/:code returns a single rate", async () => {
    const res = await authedFetch("/api/rate/USD", token);
    expect(res.status).toBe(200);

    const body = (await res.json()) as { currency_code: string };
    expect(body.currency_code).toBe("USD");
  });

  it("GET /api/rate/:code with unknown code returns 404", async () => {
    const res = await authedFetch("/api/rate/ZZZ", token);
    expect(res.status).toBe(404);
  });

  it("gives each currency its newest rate, also when they are from different days", async () => {
    await createDb()
      .insert(rate)
      .values([
        { currency_code: "AED", date: "2026-02-25", rate: "4.00000000" },
        { currency_code: "AED", date: "2026-03-09", rate: "5.00000000" },
      ])
      .onConflictDoNothing();
    const read = async (query: string) =>
      (await (await authedFetch(`/api/rate?${query}`, token)).json()) as {
        currency_code: string;
        date: string;
        rate: string;
      }[];

    const rates = await read("date=2026-03-02");
    expect(rates.find((item) => item.currency_code === "AED")).toMatchObject({
      date: "2026-02-25",
      rate: "4.00000000",
    });
    expect(rates.find((item) => item.currency_code === "USD")!.date).toBe("2026-03-02");

    const perDirham = await read("date=2026-03-02&base=AED");
    expect(Number(perDirham.find((item) => item.currency_code === "EUR")!.rate)).toBe(0.25);
  });

  describe("syncing", () => {
    afterEach(() => vi.unstubAllGlobals());
    const stub = (ecb: () => Response) =>
      vi.stubGlobal("fetch", async (input: RequestInfo | URL) =>
        String(input).includes("/v1/")
          ? ecb()
          : Response.json([
              { date: "2026-12-01", base: "EUR", quote: "USD", rate: 9 },
              { date: "2099-01-01", base: "EUR", quote: "SAR", rate: 4.1 },
              { date: "2026-12-01", base: "EUR", quote: "DOGE", rate: 7 },
            ]),
      );
    const saved = async (code: string) =>
      createDb().query.rate.findMany({
        where: { currency_code: code },
        orderBy: { date: "desc" },
      });

    it("fills in what the ECB doesn't publish, never with a date to come", async () => {
      stub(() => Response.json({ base: "EUR", date: "2026-12-01", rates: { USD: 1.07 } }));
      await syncExchangeRates();
      expect((await saved("USD"))[0]).toMatchObject({ date: "2026-12-01", rate: "1.07000000" });
      const riyal = await saved("SAR");
      expect(riyal).toHaveLength(1);
      expect(riyal[0]!.date).toBe(new Date().toISOString().slice(0, 10));
      expect(await saved("DOGE")).toEqual([]);
    });

    it("changes nothing when the ECB can't be read", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      stub(() => new Response("down", { status: 503 }));
      await syncExchangeRates();
      expect((await saved("USD"))[0]!.rate).toBe("1.07000000");
    });
  });
});
