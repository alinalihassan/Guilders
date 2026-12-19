import { z } from "zod";

import { selectRuleSchema } from "../../db/schema/rules";
import type { ListedRule } from "../../lib/rules";

const amount = z.union([z.string(), z.number()]).nullable().optional();

/** What a rule looks for and what it does. Parts that are left out stay as they were. */
export const ruleFieldsSchema = z.object({
  enabled: z.boolean().optional(),
  payee_enabled: z.boolean().optional(),
  payee_match: z.enum(["exact", "contains"]).nullable().optional(),
  payee_value: z.string().max(200).nullable().optional(),
  amount_enabled: z.boolean().optional(),
  amount_kind: z.enum(["any", "spending", "income"]).nullable().optional(),
  amount_compare: z.enum(["lt", "gt", "between", "eq"]).nullable().optional(),
  amount_value: amount,
  amount_value_max: amount,
  account_ids: z.array(z.number().int()).max(100).optional(),
  set_category_id: z.number().int().nullable().optional(),
  rename_merchant: z.string().max(200).nullable().optional(),
  tag_ids: z.array(z.number().int()).max(100).optional(),
});

export const createRuleSchema = ruleFieldsSchema;
export const updateRuleSchema = ruleFieldsSchema;
export const previewRuleSchema = ruleFieldsSchema.extend({
  id: z.number().int().optional().describe("The rule being edited, which this stands in for"),
});
export const orderRulesSchema = z.object({ ids: z.array(z.number().int()).min(1).max(1000) });

const ruleSchema = selectRuleSchema.extend({
  account_ids: z.array(z.number().int()),
  tag_ids: z.array(z.number().int()),
});
export const ruleResponseSchema = ruleSchema.extend({
  decided: z.number().describe("Payments that have their category from this rule"),
});
export const savedRuleSchema = ruleSchema.extend({
  changed: z.number().describe("Payments that changed when the rule was saved"),
});
export const changedSchema = z.object({ changed: z.number() });

export const rulePreviewSchema = z.object({
  count: z.number(),
  changes: z.number(),
  same: z.number(),
  yours: z.number(),
  earlier: z.number(),
  samples: z.array(
    z.object({
      id: z.number(),
      date: z.string(),
      description: z.string(),
      amount: z.string(),
      currency: z.string(),
      merchant_name: z.string().nullable(),
      category_id: z.number().nullable(),
      state: z.enum(["change", "same", "yours", "earlier"]),
    }),
  ),
});

export const ruleOverviewSchema = z.object({
  sources: z.object({
    user: z.number(),
    rule: z.number(),
    history: z.number(),
    known: z.number(),
    ai: z.number(),
    none: z.number(),
  }),
  suggestions: z.array(
    z.object({
      text: z.string(),
      direction: z.enum(["spending", "income"]),
      count: z.number(),
    }),
  ),
});

export type Rule = ListedRule;
export type RuleInsert = z.infer<typeof ruleFieldsSchema>;
export type { RuleOverview, RulePreview, SavedRule } from "../../lib/rules";
