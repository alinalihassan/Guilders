import * as z from "zod/v4";

import { createDb } from "../../lib/db";
import { deleteTransaction } from "../../lib/transactions";
import { attempt, makeTextPayload, type McpToolDefinition } from "./types";

export const deleteTransactionTool: McpToolDefinition<{ id: number }> = {
  name: "delete_transaction",
  description:
    "Delete a manual transaction and revert the account balance. Fails for transactions that came from a bank.",
  requiredScope: "write",
  inputSchema: { id: z.number().int() },
  handler: ({ id }, { userId }) =>
    attempt("delete this transaction", async () => {
      await deleteTransaction(createDb(), userId, id);
      return makeTextPayload({ success: true, deletedTransactionId: id });
    }),
};
