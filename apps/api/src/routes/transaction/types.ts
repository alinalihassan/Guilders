import { z } from "zod";

import { selectTagSchema } from "../../db/schema/tags";
import type { Tag } from "../../db/schema/tags";
import { insertTransactionSchema, TRANSACTION_KINDS } from "../../db/schema/transactions";
import type { InsertTransaction, Transaction as DbTransaction } from "../../db/schema/transactions";

export const transactionQuerySchema = z.object({
  accountId: z.coerce.number().int().optional(),
});

export const createTransactionSchema = insertTransactionSchema
  .omit({
    id: true,
    created_at: true,
    updated_at: true,
    locked_attributes: true,
    category_source: true,
    rule_id: true,
    merchant_by_rule: true,
    merchant_before_rule: true,
    reviewed_at: true,
    image: true,
  })
  .extend({
    notes: z.string().optional(),
    kind: z.enum(TRANSACTION_KINDS).optional(),
    tag_ids: z.array(z.number().int()).optional(),
  });

export const transactionResponseSchema = insertTransactionSchema.extend({
  id: z.number(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
  tags: z.array(selectTagSchema).default([]),
});

export type Transaction = DbTransaction & {
  tags: Tag[];
  /** The payment in the other account, for a transfer. Only when asked for one transaction. */
  other_side?: Transaction | null;
};

export type TransactionInsert = Omit<
  InsertTransaction,
  | "id"
  | "created_at"
  | "updated_at"
  | "locked_attributes"
  | "category_source"
  | "rule_id"
  | "merchant_by_rule"
  | "merchant_before_rule"
  | "reviewed_at"
  | "image"
> & {
  tag_ids?: number[];
};
