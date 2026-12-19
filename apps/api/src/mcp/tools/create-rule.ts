import { createDb } from "../../lib/db";
import { createRule } from "../../lib/rules";
import { type RuleInput, ruleInputSchema } from "./rule-input";
import { attempt, makeTextPayload, type McpToolDefinition } from "./types";

export const createRuleTool: McpToolDefinition<RuleInput> = {
  name: "create_rule",
  description:
    "Create a rule that files transactions by itself. It needs something to look for (text, amount or account) and something to do (category, merchant name or tags). Rules come before every automatic guess and are tried in order: the first that matches chooses the category and the name, tags add up. A rule applies at once to every transaction the user hasn't checked themselves, past and future; `changed` says how many that was. Use preview_rule first to see what it would do.",
  requiredScope: "write",
  inputSchema: ruleInputSchema,
  handler: (input, { userId }) =>
    attempt("create this rule", async () =>
      makeTextPayload({ userId, rule: await createRule(createDb(), userId, input) }),
    ),
};
