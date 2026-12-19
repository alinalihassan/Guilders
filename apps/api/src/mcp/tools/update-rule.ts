import * as z from "zod/v4";

import { createDb } from "../../lib/db";
import { updateRule } from "../../lib/rules";
import { type RuleInput, ruleInputSchema } from "./rule-input";
import { attempt, makeTextPayload, type McpToolDefinition } from "./types";

export const updateRuleTool: McpToolDefinition<RuleInput & { id: number }> = {
  name: "update_rule",
  description:
    "Change a rule. What is left out stays as it was. Transactions the user hasn't checked follow the rule at once: ones it no longer matches go back to being worked out. `changed` says how many transactions changed.",
  requiredScope: "write",
  inputSchema: { id: z.number().int(), ...ruleInputSchema },
  handler: ({ id, ...input }, { userId }) =>
    attempt("update this rule", async () =>
      makeTextPayload({ userId, rule: await updateRule(createDb(), userId, id, input) }),
    ),
};
