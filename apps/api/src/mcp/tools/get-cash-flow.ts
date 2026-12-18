import * as z from "zod/v4";

import { daysBetweenUtc } from "../../lib/calendar-dates";
import { createDb } from "../../lib/db";
import { getCashFlow } from "../../lib/transaction-query";
import { makeTextPayload, type McpToolDefinition, userCurrency } from "./types";

export const getCashFlowTool: McpToolDefinition<{ from: string; to: string }> = {
  name: "get_cash_flow",
  description:
    "Income and spending between two dates, by month, category and merchant, next to the period before. Transfers between own accounts are left out and refunds lower spending. Use this for questions about totals instead of adding up transactions.",
  requiredScope: "read",
  inputSchema: { from: z.iso.date(), to: z.iso.date() },
  handler: async ({ from, to }, { userId }) => {
    if (from > to || daysBetweenUtc(from, to) > 366 * 10) {
      return {
        isError: true,
        content: [{ type: "text", text: "'from' must be before 'to', at most ten years apart." }],
      };
    }
    try {
      const db = createDb();
      return makeTextPayload(
        await getCashFlow(db, userId, await userCurrency(db, userId), from, to),
      );
    } catch (error) {
      console.error("MCP get_cash_flow failed:", error);
      return { isError: true, content: [{ type: "text", text: "Failed to get cash flow." }] };
    }
  },
};
