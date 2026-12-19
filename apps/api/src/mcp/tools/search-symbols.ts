import * as z from "zod/v4";

import { createDb } from "../../lib/db";
import { getCoinQuote, getQuote, searchSymbols } from "../../lib/market";
import { makeTextPayload, type McpToolDefinition, userCurrency } from "./types";

type SearchSymbolsInput = { query: string; currency?: string };

const WITH_PRICE = 3;

export const searchSymbolsTool: McpToolDefinition<SearchSymbolsInput> = {
  name: "search_symbols",
  description:
    "Find stocks, funds and coins by name, ticker or ISIN, with today's price for the best matches. Use the quote's symbol as ticker in create_account",
  requiredScope: "read",
  inputSchema: {
    query: z.string().min(1).max(60),
    currency: z.string().length(3).optional().describe("Currency for coin prices"),
  },
  handler: async ({ query, currency }, { userId }) => {
    const found = await searchSymbols(query);
    if (!found) {
      return {
        isError: true,
        content: [{ type: "text", text: "Prices can't be reached right now." }],
      };
    }
    const coinCurrency = currency ?? (await userCurrency(createDb(), userId));
    const results = await Promise.all(
      found.map(async (item, index) => ({
        symbol: item.symbol,
        name: item.name,
        exchange: item.exchange,
        type: item.type,
        quote:
          index >= WITH_PRICE
            ? undefined
            : item.type === "crypto"
              ? await getCoinQuote(item.symbol, coinCurrency)
              : await getQuote(item.symbol),
      })),
    );
    return makeTextPayload({ userId, results });
  },
};
