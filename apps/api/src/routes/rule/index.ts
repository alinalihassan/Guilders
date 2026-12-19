import { Hono } from "hono";
import { z } from "zod";

import { documented, idParamSchema, successSchema, validate } from "../../lib/http";
import {
  createRule,
  deleteRule,
  listRules,
  previewRule,
  reorderRules,
  rulesAtWork,
  rulesOverview,
  runRules,
  updateRule,
} from "../../lib/rules";
import { requireAuth, type AuthEnv } from "../../middleware/auth";
import { errorSchema } from "../../utils/error";
import {
  changedSchema,
  createRuleSchema,
  orderRulesSchema,
  previewRuleSchema,
  ruleOverviewSchema,
  rulePreviewSchema,
  ruleResponseSchema,
  rulesAtWorkSchema,
  savedRuleSchema,
  updateRuleSchema,
} from "./types";

const LIVE =
  "Rules are asked again about every transaction the user hasn't checked themselves, so the change shows at once.";

export const ruleRoutes = new Hono<AuthEnv>()
  .use(requireAuth)
  .get(
    "/",
    documented({
      tags: ["Rules"],
      summary: "Get rules",
      description:
        "The user's rules in the order they are tried, each with the number of transactions it filed.",
      responses: { 200: z.array(ruleResponseSchema) },
    }),
    async (c) => c.json(await listRules(c.get("db"), c.get("user").id), 200),
  )
  .get(
    "/overview",
    documented({
      tags: ["Rules"],
      summary: "What decides categories",
      description:
        "How many transactions got their category from the user, a rule, earlier choices, the built-in lists or the model, and names without a category that are worth a rule.",
      responses: { 200: ruleOverviewSchema },
    }),
    async (c) => c.json(await rulesOverview(c.get("db"), c.get("user").id), 200),
  )
  .get(
    "/matching/:transactionId",
    documented({
      tags: ["Rules"],
      summary: "Rules that fit a transaction",
      description:
        "The rules that match one transaction, in the order they are tried, and which of them decide its category and its merchant name.",
      responses: { 200: rulesAtWorkSchema, 404: errorSchema },
    }),
    async (c) => {
      const id = Number(c.req.param("transactionId"));
      if (!Number.isInteger(id)) return c.json({ error: "Transaction not found" }, 404);
      return c.json(await rulesAtWork(c.get("db"), c.get("user").id, id), 200);
    },
  )
  .post(
    "/",
    documented({
      tags: ["Rules"],
      summary: "Create rule",
      description: `A rule needs something to look for and something to do. The first rule that matches chooses the category and the name, and tags add up. ${LIVE}`,
      responses: { 200: savedRuleSchema, 400: errorSchema, 404: errorSchema },
    }),
    validate("json", createRuleSchema),
    async (c) => c.json(await createRule(c.get("db"), c.get("user").id, c.req.valid("json")), 200),
  )
  .post(
    "/preview",
    documented({
      tags: ["Rules"],
      summary: "Preview a rule",
      description:
        "What saving this rule would do: how many transactions it matches, how many would change, and how many stay as they are because the user sorted them or an earlier rule files them.",
      responses: { 200: rulePreviewSchema, 400: errorSchema },
    }),
    validate("json", previewRuleSchema),
    async (c) => {
      const { id, transaction_id, ...fields } = c.req.valid("json");
      return c.json(
        await previewRule(c.get("db"), c.get("user").id, fields, id, transaction_id),
        200,
      );
    },
  )
  .post(
    "/apply",
    documented({
      tags: ["Rules"],
      summary: "Run the rules",
      description: `${LIVE} This happens by itself after every change, import and sync.`,
      responses: { 200: changedSchema },
    }),
    async (c) => c.json({ changed: await runRules(c.get("db"), c.get("user").id) }, 200),
  )
  .put(
    "/order",
    documented({
      tags: ["Rules"],
      summary: "Reorder rules",
      description: `Rules are tried in the order of \`ids\`. ${LIVE}`,
      responses: { 200: changedSchema, 404: errorSchema },
    }),
    validate("json", orderRulesSchema),
    async (c) =>
      c.json(await reorderRules(c.get("db"), c.get("user").id, c.req.valid("json").ids), 200),
  )
  .put(
    "/:id",
    documented({
      tags: ["Rules"],
      summary: "Update rule",
      description: `Change a rule, or switch it off with \`enabled\`. ${LIVE}`,
      responses: { 200: savedRuleSchema, 400: errorSchema, 404: errorSchema },
    }),
    validate("param", idParamSchema),
    validate("json", updateRuleSchema),
    async (c) =>
      c.json(
        await updateRule(
          c.get("db"),
          c.get("user").id,
          c.req.valid("param").id,
          c.req.valid("json"),
        ),
        200,
      ),
  )
  .delete(
    "/:id",
    documented({
      tags: ["Rules"],
      summary: "Delete rule",
      description:
        "Transactions the rule filed go back to being worked out, unless the user checked them.",
      responses: { 200: successSchema.extend({ changed: z.number() }), 404: errorSchema },
    }),
    validate("param", idParamSchema),
    async (c) => {
      const { changed } = await deleteRule(c.get("db"), c.get("user").id, c.req.valid("param").id);
      return c.json({ success: true, changed }, 200);
    },
  );
