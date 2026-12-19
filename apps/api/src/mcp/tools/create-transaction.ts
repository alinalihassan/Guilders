import * as z from "zod/v4";

import { TRANSACTION_KINDS, type TransactionKind } from "../../db/schema/transactions";
import { createDb } from "../../lib/db";
import { createTransaction } from "../../lib/transactions";
import { attempt, makeTextPayload, type McpToolDefinition } from "./types";

type CreateTransactionInput = {
  account_id: number;
  amount: number;
  currency: string;
  timestamp: string;
  description: string;
  category_id?: number;
  merchant_id?: number;
  kind?: TransactionKind;
  notes?: string;
  tag_ids?: number[];
};

export const createTransactionTool: McpToolDefinition<CreateTransactionInput> = {
  name: "create_transaction",
  description: "Create a new transaction and update the associated account balance",
  requiredScope: "write",
  inputSchema: {
    account_id: z.number().int(),
    amount: z.number(),
    currency: z.string().length(3),
    timestamp: z.iso.datetime(),
    description: z.string().min(1),
    category_id: z.number().int().optional(),
    merchant_id: z.number().int().positive().optional(),
    kind: z
      .enum(TRANSACTION_KINDS)
      .optional()
      .describe("transfer for money between the user's own accounts, refund for money back"),
    notes: z.string().optional(),
    tag_ids: z.array(z.number().int()).optional(),
  },
  handler: ({ amount, ...fields }, { userId }) =>
    attempt("create this transaction", async () =>
      makeTextPayload({
        userId,
        transaction: await createTransaction(createDb(), userId, {
          ...fields,
          amount: amount.toString(),
        }),
      }),
    ),
};
