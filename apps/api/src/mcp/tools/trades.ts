import * as z from "zod/v4";

import { createDb } from "../../lib/db";
import { getPerformance } from "../../lib/performance";
import { createTrade, deleteTrade, listTrades } from "../../lib/trades";
import { attempt, makeTextPayload, type McpToolDefinition } from "./types";

const LATEST_TRADES = 100;

export const getPerformanceTool: McpToolDefinition<{ account_id: number }> = {
  name: "get_performance",
  description:
    "What an investment account or a single holding has earned: gains, dividends, the yearly return, every position, and the latest trades",
  requiredScope: "read",
  inputSchema: { account_id: z.number().int() },
  handler: ({ account_id: accountId }, { userId }) =>
    attempt("read the performance", async () => {
      const db = createDb();
      // The line for the chart is hundreds of numbers that the totals already sum up.
      const { earned: _earned, ...performance } = await getPerformance(db, userId, accountId);
      const trades = await listTrades(db, userId, accountId);
      return makeTextPayload({ userId, performance, trades: trades.slice(0, LATEST_TRADES) });
    }),
};

type CreateTradeInput = {
  holding_id: number;
  side: "buy" | "sell";
  units: number;
  amount: number;
  fee?: number;
  date: string;
};

export const createTradeTool: McpToolDefinition<CreateTradeInput> = {
  name: "create_trade",
  description:
    "Add a purchase or sale of a holding the user keeps themselves. Also changes its units and cost",
  requiredScope: "write",
  inputSchema: {
    holding_id: z.number().int().describe("Account id of the holding"),
    side: z.enum(["buy", "sell"]),
    units: z.number().positive(),
    amount: z.number().nonnegative().describe("Total paid or received, with costs"),
    fee: z.number().nonnegative().optional().describe("The part of the amount that was costs"),
    date: z.iso.date(),
  },
  handler: ({ holding_id: holdingId, date, ...input }, { userId }) =>
    attempt("add this trade", async () =>
      makeTextPayload({
        userId,
        trade: await createTrade(createDb(), userId, holdingId, {
          side: input.side,
          units: input.units.toFixed(8),
          amount: input.amount.toFixed(4),
          fee: input.fee?.toFixed(4),
          traded_at: new Date(`${date}T12:00:00Z`),
        }),
      }),
    ),
};

export const deleteTradeTool: McpToolDefinition<{ id: number }> = {
  name: "delete_trade",
  description: "Take back a purchase or sale the user added, as if it never happened",
  requiredScope: "write",
  inputSchema: { id: z.number().int() },
  handler: ({ id }, { userId }) =>
    attempt("remove this trade", async () => {
      await deleteTrade(createDb(), userId, id);
      return makeTextPayload({ userId, deleted: id });
    }),
};
