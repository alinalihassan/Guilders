import * as z from "zod/v4";

import type { RuleInput } from "../../lib/rules";

export type { RuleInput };

/** The same for making, changing and trying out a rule. */
export const ruleInputSchema = {
  enabled: z.boolean().optional().describe("false switches the rule off without deleting it"),
  payee_enabled: z.boolean().optional().describe("Look at the merchant name and the description"),
  payee_match: z.enum(["exact", "contains"]).nullable().optional(),
  payee_value: z
    .string()
    .nullable()
    .optional()
    .describe("Text to look for. Capitals and accents make no difference"),
  amount_enabled: z.boolean().optional().describe("Look at the amount"),
  amount_kind: z
    .enum(["any", "spending", "income"])
    .nullable()
    .optional()
    .describe("spending is money out, income is money in"),
  amount_compare: z
    .enum(["lt", "gt", "between", "eq"])
    .nullable()
    .optional()
    .describe("Compared without the sign: under, over, between two amounts, or exactly"),
  amount_value: z.union([z.string(), z.number()]).nullable().optional(),
  amount_value_max: z
    .union([z.string(), z.number()])
    .nullable()
    .optional()
    .describe("The other end for between"),
  account_ids: z.array(z.number().int()).optional().describe("Only in these accounts"),
  set_category_id: z
    .number()
    .int()
    .nullable()
    .optional()
    .describe("Category to file under. The Transfers category makes it a transfer"),
  rename_merchant: z.string().nullable().optional().describe("Merchant name to give it"),
  tag_ids: z.array(z.number().int()).optional().describe("Tags to add"),
};
