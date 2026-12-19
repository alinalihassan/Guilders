import * as z from "zod/v4";

import { getBudgets } from "../../lib/budgets";
import { todayUtcDate } from "../../lib/calendar-dates";
import { createDb } from "../../lib/db";
import { makeTextPayload, type McpToolDefinition, userCurrency } from "./types";

export const getBudgetsTool: McpToolDefinition<{ month?: string }> = {
  name: "get_budgets",
  description:
    "Monthly budgets with what was spent, which bills are still to come and what is usually spent, plus the categories without a budget. Set one with update_category and monthly_budget; `usual` is a good start.",
  requiredScope: "read",
  inputSchema: {
    month: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .optional()
      .describe("YYYY-MM, this month when left out"),
  },
  handler: async ({ month }, { userId }) => {
    try {
      const db = createDb();
      return makeTextPayload(
        await getBudgets(
          db,
          userId,
          await userCurrency(db, userId),
          month ?? todayUtcDate().slice(0, 7),
        ),
      );
    } catch (error) {
      console.error("MCP get_budgets failed:", error);
      return { isError: true, content: [{ type: "text", text: "Failed to get budgets." }] };
    }
  },
};
