import { Hono } from "hono";
import { z } from "zod";

import { hasRate } from "../../lib/holdings";
import {
  getHouseQuarters,
  houseIndexOn,
  houseRegionName,
  houseRegions,
} from "../../lib/house-prices";
import { documented, jsonError, validate } from "../../lib/http";
import { getCoinQuote, getQuote, searchSymbols, symbolLogo } from "../../lib/market";
import { readWallet } from "../../lib/wallets";
import { requireAuth, type AuthEnv } from "../../middleware/auth";
import { errorSchema } from "../../utils/error";

const symbolType = z.enum(["stock", "fund", "crypto", "property"]);

const housePriceSchema = z.object({
  symbol: z.string(),
  region: z.string(),
  /** The index on the day asked for, and now. 2020 is 100. */
  index_then: z.number(),
  index_now: z.number(),
  as_of: z.string(),
});

const marketSymbolSchema = z.object({
  symbol: z.string(),
  name: z.string(),
  exchange: z.string().nullable(),
  type: symbolType,
  logo_url: z.string(),
});

/** The coin in the wallet, ready to ask prices for, and how much of it there is. */
const walletSchema = marketSymbolSchema.extend({ units: z.number() });

const quoteSchema = z.object({
  symbol: z.string(),
  name: z.string(),
  type: symbolType,
  price: z.number(),
  currency: z.string(),
  change: z.number().nullable(),
  logo_url: z.string(),
});

export type { MarketSymbol, Quote } from "../../lib/market";

export const marketRoutes = new Hono<AuthEnv>()
  .use(requireAuth)
  .get(
    "/search",
    documented({
      tags: ["Market"],
      summary: "Find a stock, fund or coin",
      description: "Search by name, ticker or ISIN.",
      responses: { 200: z.array(marketSymbolSchema), 500: errorSchema },
    }),
    validate("query", z.object({ q: z.string().trim().min(1).max(60) })),
    async (c) => {
      const found = await searchSymbols(c.req.valid("query").q);
      if (!found) return jsonError(c, 500, "Prices can't be reached right now");
      return c.json(found, 200);
    },
  )
  .get(
    "/quote",
    documented({
      tags: ["Market"],
      summary: "Get today's price",
      description:
        "The price of a stock, fund or coin. Coins are priced in your own currency where possible, or in the one you ask for.",
      responses: { 200: quoteSchema, 404: errorSchema },
    }),
    validate(
      "query",
      z.object({
        symbol: z.string().trim().min(1).max(20),
        type: symbolType.optional(),
        currency: z.string().length(3).optional(),
      }),
    ),
    async (c) => {
      const { symbol, type, currency } = c.req.valid("query");
      const userCurrency = (c.get("user") as { currency?: string }).currency ?? "EUR";
      const quote =
        type === "crypto"
          ? await getCoinQuote(symbol, currency ?? userCurrency)
          : await getQuote(symbol);
      if (!quote) return jsonError(c, 404, "No price found");
      const known = await c.get("db").query.currency.findFirst({ where: { code: quote.currency } });
      if (!known || !(await hasRate(c.get("db"), quote.currency)))
        return jsonError(c, 404, `Prices in ${quote.currency} aren't supported yet`);
      return c.json(quote, 200);
    },
  )
  .get(
    "/wallet",
    documented({
      tags: ["Market"],
      summary: "Look up a wallet",
      description:
        "What a public Bitcoin, Ethereum or Solana address holds. Only the address is sent to that network.",
      responses: { 200: walletSchema, 404: errorSchema, 500: errorSchema },
    }),
    validate("query", z.object({ address: z.string().trim().min(1).max(100) })),
    async (c) => {
      try {
        const wallet = await readWallet(c.req.valid("query").address);
        if (!wallet) return jsonError(c, 404, "Not an address we know");
        return c.json(
          {
            symbol: wallet.coin,
            name: `${wallet.name} wallet`,
            exchange: null,
            type: "crypto" as const,
            logo_url: symbolLogo(wallet.coin, "crypto"),
            units: wallet.units,
          },
          200,
        );
      } catch (error) {
        console.warn("[wallets]", error instanceof Error ? error.message : error);
        return jsonError(c, 500, "That network can't be reached right now");
      }
    },
  )
  .get(
    "/house-prices/regions",
    documented({
      tags: ["Market"],
      summary: "List regions with house prices",
      description: "Dutch provinces and the four biggest cities.",
      responses: { 200: z.array(z.object({ symbol: z.string(), name: z.string() })) },
    }),
    (c) => c.json(houseRegions, 200),
  )
  .get(
    "/house-prices",
    documented({
      tags: ["Market"],
      summary: "See how house prices moved since a day",
      description:
        "From Statistics Netherlands. To let a home follow it, create a property account with this symbol as its ticker and what you paid divided by index_then as its units.",
      responses: { 200: housePriceSchema, 404: errorSchema },
    }),
    validate(
      "query",
      z.object({ symbol: z.string().trim().min(1).max(20), date: z.iso.date().optional() }),
    ),
    async (c) => {
      const { symbol, date } = c.req.valid("query");
      const quarters = await getHouseQuarters(symbol);
      if (!quarters) return jsonError(c, 404, "No house prices for this region right now");
      const latest = quarters.at(-1)!;
      return c.json(
        {
          symbol: symbol.toUpperCase(),
          region: houseRegionName(symbol),
          index_then: date ? houseIndexOn(quarters, date) : latest.index,
          index_now: latest.index,
          as_of: `${latest.year}-Q${latest.quarter}`,
        },
        200,
      );
    },
  );
