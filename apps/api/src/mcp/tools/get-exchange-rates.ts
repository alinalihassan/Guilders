import * as z from "zod/v4";

import { createDb } from "../../lib/db";
import { ratesOn } from "../../lib/rates";
import { makeTextPayload, type McpToolDefinition } from "./types";

type GetExchangeRatesInput = {
  date: string;
  base?: string;
};

export const getExchangeRatesTool: McpToolDefinition<GetExchangeRatesInput> = {
  name: "get_exchange_rates",
  description:
    "Return exchange rates for a specific date with optional base currency conversion (defaults to EUR)",
  requiredScope: "read",
  inputSchema: {
    date: z.string().date(),
    base: z.string().length(3).optional(),
  },
  handler: async ({ date, base }, _context) => {
    try {
      const rates = await ratesOn(createDb(), { date, base });
      if (!rates) {
        return {
          isError: true,
          content: [{ type: "text", text: `Base currency ${base} not found in rates.` }],
        };
      }
      if (rates.length === 0) {
        return {
          isError: true,
          content: [{ type: "text", text: `No exchange rates available for ${date}.` }],
        };
      }
      return makeTextPayload({ date, base: base ?? "EUR", count: rates.length, rates });
    } catch (error) {
      console.error("MCP get_exchange_rates failed:", error);
      return {
        isError: true,
        content: [{ type: "text", text: "Failed to fetch exchange rates." }],
      };
    }
  },
};
