import * as z from "zod/v4";

import { createDb } from "../../lib/db";
import { searchTransactions } from "../../lib/transaction-query";
import { makeTextPayload, type McpToolDefinition, userCurrency } from "./types";

type SearchTransactionsInput = {
  q?: string;
  from?: string;
  to?: string;
  account_id?: number;
  category_id?: number;
  merchant_id?: number;
  type?: "spending" | "income" | "transfer" | "refund";
  needs_category?: boolean;
  limit: number;
  offset: number;
};

export const searchTransactionsTool: McpToolDefinition<SearchTransactionsInput> = {
  name: "search_transactions",
  description:
    "Search transactions by text, period, account, category, merchant or type. Returns one page plus the number of matches and their total spending and income in the user's currency. Set needs_category to list the ones waiting for a category.",
  requiredScope: "read",
  inputSchema: {
    q: z.string().trim().max(200).optional().describe("Name, note or amount"),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    account_id: z.number().int().optional(),
    category_id: z.number().int().optional(),
    merchant_id: z.number().int().optional(),
    type: z.enum(["spending", "income", "transfer", "refund"]).optional(),
    needs_category: z.boolean().optional(),
    limit: z.number().int().min(1).max(100).default(50),
    offset: z.number().int().min(0).default(0),
  },
  handler: async (
    { account_id, category_id, merchant_id, needs_category, limit, offset, ...filters },
    { userId },
  ) => {
    try {
      const db = createDb();
      const result = await searchTransactions(
        db,
        userId,
        await userCurrency(db, userId),
        {
          ...filters,
          account: account_id,
          category: category_id,
          merchant: merchant_id,
          review: needs_category,
        },
        { limit, offset },
      );
      return makeTextPayload({
        ...result,
        items: result.items.map((item) => ({
          id: item.id,
          date: item.timestamp,
          title: item.title,
          amount: item.amount,
          currency: item.currency,
          kind: item.kind,
          account_id: item.account_id,
          other_account_id: item.other_account_id,
          category_id: item.category_id,
          merchant_id: item.merchant_id,
          notes: item.notes,
          tags: item.tags.map((tag) => tag.name),
        })),
      });
    } catch (error) {
      console.error("MCP search_transactions failed:", error);
      return {
        isError: true,
        content: [{ type: "text", text: "Failed to search transactions." }],
      };
    }
  },
};
