import { createDb } from "../../lib/db";
import { listRules, rulesOverview } from "../../lib/rules";
import { attempt, makeTextPayload, type McpToolDefinition } from "./types";

export const getRulesTool: McpToolDefinition<Record<string, never>> = {
  name: "get_rules",
  description:
    "The user's rules in the order they are tried, each with `decided`: how many transactions have their category from it. Also `sources`, how many transactions got their category from the user, a rule, earlier choices (history), the built-in lists (known) or the model (ai), and `suggestions`: names that keep coming back without a category and are worth a rule.",
  requiredScope: "read",
  inputSchema: {},
  handler: (_input, { userId }) =>
    attempt("fetch the rules", async () => {
      const db = createDb();
      const [rules, overview] = await Promise.all([
        listRules(db, userId),
        rulesOverview(db, userId),
      ]);
      return makeTextPayload({ userId, count: rules.length, rules, ...overview });
    }),
};
