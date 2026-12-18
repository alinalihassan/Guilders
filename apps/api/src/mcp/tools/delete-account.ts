import * as z from "zod/v4";

import { deleteAccount } from "../../lib/accounts";
import { createDb } from "../../lib/db";
import { attempt, makeTextPayload, type McpToolDefinition } from "./types";

export const deleteAccountTool: McpToolDefinition<{ id: number }> = {
  name: "delete_account",
  description:
    "Delete a manual account and all its children. Fails for synced (provider-managed) accounts; only accounts created manually can be deleted.",
  requiredScope: "write",
  inputSchema: { id: z.number().int() },
  handler: ({ id }, { userId }) =>
    attempt("delete this account", async () => {
      await deleteAccount(createDb(), userId, id);
      return makeTextPayload({ success: true, deletedAccountId: id });
    }),
};
