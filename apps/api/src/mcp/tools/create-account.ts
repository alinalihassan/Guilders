import * as z from "zod/v4";

import { AccountSubtypeEnum } from "../../db/schema/enums";
import { createAccount } from "../../lib/accounts";
import { createDb } from "../../lib/db";
import { attempt, makeTextPayload, type McpToolDefinition } from "./types";

type CreateAccountInput = {
  name: string;
  subtype: AccountSubtypeEnum;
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
    subtype: z.enum(AccountSubtypeEnum),
    value: z.number(),
    currency: z.string().length(3),
    notes: z.string().optional(),
    ticker: z.string().max(20).optional().describe("Yahoo Finance symbol, such as AAPL or BTC-EUR"),
    units: z.number().positive().optional(),
    cost: z.number().nonnegative().optional().describe("What was paid in total"),
    parent_id: z.number().int().optional().describe("The investment account that holds it"),
  },
  handler: ({ value, units, cost, parent_id: parent, ...fields }, { userId }) =>
    attempt("create this account", async () =>
      makeTextPayload({
        userId,
        account: await createAccount(createDb(), userId, {
          ...fields,
          value: value.toString(),
          units: units?.toString(),
          cost: cost?.toString(),
          parent,
        }),
      }),
    ),
};
