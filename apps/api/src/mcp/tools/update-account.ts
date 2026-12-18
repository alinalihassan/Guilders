import * as z from "zod/v4";

import { AccountSubtypeEnum } from "../../db/schema/enums";
import { updateAccount } from "../../lib/accounts";
import { createDb } from "../../lib/db";
import { attempt, makeTextPayload, type McpToolDefinition } from "./types";

type UpdateAccountInput = {
  id: number;
  name?: string;
  subtype?: AccountSubtypeEnum;
  value?: number;
  currency?: string;
  notes?: string;
  units?: number;
  cost?: number;
};

export const updateAccountTool: McpToolDefinition<UpdateAccountInput> = {
  name: "update_account",
  description:
    "Update an existing account (name, subtype, value, currency, notes, or the units and total cost of a holding)",
  requiredScope: "write",
  inputSchema: {
    id: z.number().int(),
    name: z.string().min(1).max(100).optional(),
    subtype: z.enum(AccountSubtypeEnum).optional(),
    value: z.number().optional(),
    currency: z.string().length(3).optional(),
    notes: z.string().optional(),
    units: z.number().positive().optional(),
    cost: z.number().nonnegative().optional(),
  },
  handler: ({ id, value, units, cost, ...fields }, { userId }) =>
    attempt("update this account", async () =>
      makeTextPayload({
        userId,
        account: await updateAccount(createDb(), userId, id, {
          ...fields,
          ...(value !== undefined && { value: value.toString() }),
          ...(units !== undefined && { units: units.toString() }),
          ...(cost !== undefined && { cost: cost.toString() }),
        }),
      }),
    ),
};
