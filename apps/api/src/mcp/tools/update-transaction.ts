import * as z from "zod/v4";

import { TRANSACTION_KINDS, type TransactionKind } from "../../db/schema/transactions";
import { createDb } from "../../lib/db";
import { updateTransaction } from "../../lib/transactions";
import { attempt, makeTextPayload, type McpToolDefinition } from "./types";

type UpdateTransactionInput = {
  id: number;
  account_id?: number;
  amount?: number;
  currency?: string;
  timestamp?: string;
  description?: string;
  category_id?: number | null;
  merchant_id?: number | null;
  kind?: TransactionKind;
  notes?: string;
  tag_ids?: number[];
};

export const updateTransactionTool: McpToolDefinition<UpdateTransactionInput> = {
  name: "update_transaction",
  description:
    "Update a transaction and adjust the associated account balance. A category set here counts as the user's own choice and isn't changed by automatic categorization. Other spending at the same merchant moves to it too, except what the user or a rule filed.",
  requiredScope: "write",
  inputSchema: {
    id: z.number().int(),
    account_id: z.number().int().optional(),
    amount: z.number().optional(),
    currency: z.string().length(3).optional(),
    timestamp: z.iso.datetime().optional(),
    description: z.string().min(1).optional(),
    category_id: z.number().int().nullable().optional(),
    merchant_id: z.number().int().nullable().optional(),
    kind: z.enum(TRANSACTION_KINDS).optional(),
    notes: z.string().optional(),
    tag_ids: z.array(z.number().int()).optional().describe("Replaces all tags"),
  },
  handler: ({ id, amount, ...fields }, { userId }) =>
    attempt("update this transaction", async () =>
      makeTextPayload({
        userId,
        transaction: await updateTransaction(createDb(), userId, id, {
          ...fields,
          ...(amount !== undefined && { amount: amount.toString() }),
        }),
      }),
    ),
};
