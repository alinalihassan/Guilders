import { Hono } from "hono";
import { z } from "zod";

import { documented, jsonError, validate } from "../../lib/http";
import { getCoinQuote, getQuote, searchSymbols } from "../../lib/market";
import { requireAuth, type AuthEnv } from "../../middleware/auth";
import { errorSchema } from "../../utils/error";

const symbolType = z.enum(["stock", "fund", "crypto"]);

const marketSymbolSchema = z.object({
  symbol: z.string(),
  name: z.string(),
  exchange: z.string().nullable(),
  type: symbolType,
  logo_url: z.string(),
});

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
      if (!known) return jsonError(c, 404, `Prices in ${quote.currency} aren't supported yet`);
      return c.json(quote, 200);
    },
  );
