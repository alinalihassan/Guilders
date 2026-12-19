import * as z from "zod/v4";

import { createDb } from "../../lib/db";
import { previewRule } from "../../lib/rules";
import { type RuleInput, ruleInputSchema } from "./rule-input";
import { attempt, makeTextPayload, type McpToolDefinition } from "./types";

export const previewRuleTool: McpToolDefinition<RuleInput & { id?: number }> = {
  name: "preview_rule",
  description:
    "See what a rule would do without saving it: `count` transactions match, `changes` would change, `same` are already right, `yours` the user sorted themselves and stay as they are, `earlier` are filed by a rule that comes first. Pass `id` when trying out a change to an existing rule.",
  requiredScope: "read",
  inputSchema: {
    id: z.number().int().optional().describe("The rule being changed"),
    ...ruleInputSchema,
  },
  handler: ({ id, ...input }, { userId }) =>
    attempt("preview this rule", async () =>
      makeTextPayload({ userId, ...(await previewRule(createDb(), userId, input, id)) }),
    ),
};
