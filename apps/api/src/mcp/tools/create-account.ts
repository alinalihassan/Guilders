import * as z from "zod/v4";

import { account } from "../../db/schema/accounts";
import { AccountSubtypeEnum, AccountTypeEnum } from "../../db/schema/enums";
import { createDb } from "../../lib/db";
import { canHoldInvestments, pricedValue, refreshParentValue } from "../../lib/holdings";
import { subtypeToType } from "../../routes/account/types";
import { makeTextPayload, type McpToolDefinition } from "./types";

type CreateAccountInput = {
  name: string;
  subtype: string;
  value: number;
  currency: string;
  notes?: string;
  ticker?: string;
  units?: number;
  cost?: number;
  parent_id?: number;
};

export const createAccountTool: McpToolDefinition<CreateAccountInput> = {
  name: "create_account",
  description:
    "Create a new manual account. For shares, funds or coins, pass ticker and units (find the ticker with search_symbols) and the value follows the market price; add parent_id to put them in an investment account",
  requiredScope: "write",
  inputSchema: {
    name: z.string().min(1).max(100),
    subtype: z.enum(Object.values(AccountSubtypeEnum) as [string, ...string[]]),
    value: z.number(),
    currency: z.string().length(3),
    notes: z.string().optional(),
    ticker: z.string().max(20).optional().describe("Yahoo Finance symbol, such as AAPL or BTC-EUR"),
    units: z.number().positive().optional(),
    cost: z.number().nonnegative().optional().describe("What was paid in total"),
    parent_id: z.number().int().optional().describe("The investment account that holds it"),
  },
  handler: async (input, { userId }) => {
    try {
      const { name, subtype, value, currency, notes, ticker, parent_id } = input;
      const units = input.units?.toString();
      const db = createDb();
      if (parent_id != null && !(await canHoldInvestments(db, userId, parent_id))) {
        return {
          isError: true,
          content: [{ type: "text", text: "parent_id must be a manual investment account." }],
        };
      }
      const type = subtypeToType[subtype] || AccountTypeEnum.asset;

      let adjustedValue = Number((await pricedValue(db, { ticker, units, currency })) ?? value);
      if (type === AccountTypeEnum.liability && adjustedValue > 0) {
        adjustedValue = -adjustedValue;
      }

      const [newAccount] = await db
        .insert(account)
        .values({
          name,
          subtype: subtype as AccountSubtypeEnum,
          type: type as AccountTypeEnum,
          value: adjustedValue.toString(),
          currency,
          notes: notes ?? "",
          ticker,
          units,
          cost: input.cost?.toString(),
          parent: parent_id,
          user_id: userId,
          created_at: new Date(),
          updated_at: new Date(),
        })
        .returning();

      if (!newAccount) {
        return {
          isError: true,
          content: [{ type: "text", text: "Failed to create account." }],
        };
      }

      await refreshParentValue(db, userId, parent_id);

      return makeTextPayload({
        userId,
        account: newAccount,
      });
    } catch (error) {
      console.error("MCP create_account failed:", error);
      return {
        isError: true,
        content: [{ type: "text", text: "Failed to create account." }],
      };
    }
  },
};
