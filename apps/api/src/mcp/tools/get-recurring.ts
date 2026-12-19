import { createDb } from "../../lib/db";
import { getRecurring } from "../../lib/transaction-query";
import { makeTextPayload, type McpToolDefinition, userCurrency } from "./types";

export const getRecurringTool: McpToolDefinition<Record<string, never>> = {
  name: "get_recurring",
  description:
    "Bills, subscriptions and income that repeat, with how often, the usual and latest amount, the cost per month and the next expected date.",
  requiredScope: "read",
  inputSchema: {},
  handler: async (_input, { userId }) => {
    try {
      const db = createDb();
      return makeTextPayload({
        recurring: await getRecurring(db, userId, await userCurrency(db, userId)),
      });
    } catch (error) {
      console.error("MCP get_recurring failed:", error);
      return {
        isError: true,
        content: [{ type: "text", text: "Failed to get recurring payments." }],
      };
    }
  },
};
