import * as z from "zod/v4";

import { createDb } from "../../lib/db";
import { deleteRule } from "../../lib/rules";
import { attempt, makeTextPayload, type McpToolDefinition } from "./types";

export const deleteRuleTool: McpToolDefinition<{ id: number }> = {
  name: "delete_rule",
  description:
    "Delete a rule. Transactions it filed go back to being worked out, unless the user checked them; `changed` says how many changed. To pause a rule, use update_rule with enabled false.",
  requiredScope: "write",
  inputSchema: { id: z.number().int() },
  handler: ({ id }, { userId }) =>
    attempt("delete this rule", async () =>
      makeTextPayload({ userId, success: true, ...(await deleteRule(createDb(), userId, id)) }),
    ),
};
