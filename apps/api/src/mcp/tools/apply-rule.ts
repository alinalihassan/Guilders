import { createDb } from "../../lib/db";
import { runRules } from "../../lib/rules";
import { attempt, makeTextPayload, type McpToolDefinition } from "./types";

export const applyRuleTool: McpToolDefinition<Record<string, never>> = {
  name: "apply_rule",
  description:
    "Ask every rule again about all transactions the user hasn't checked themselves. This already happens after each change to a rule, each import and each sync, so it is rarely needed. `changed` says how many transactions changed.",
  requiredScope: "write",
  inputSchema: {},
  handler: (_input, { userId }) =>
    attempt("apply the rules", async () =>
      makeTextPayload({ userId, changed: await runRules(createDb(), userId) }),
    ),
};
