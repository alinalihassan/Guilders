import { and, eq, inArray, isNull, ne, or, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { account } from "../../db/schema/accounts";
import { selectMerchantSchema } from "../../db/schema/merchants";
import { selectTagSchema } from "../../db/schema/tags";
import {
  CATEGORY_SOURCES,
  selectTransactionSchema,
  transaction,
  TRANSACTION_KINDS,
} from "../../db/schema/transactions";
import { changeBalance } from "../../lib/balances";
import { parseUtcDate } from "../../lib/calendar-dates";
import type { Database } from "../../lib/db";
import { queueCategories } from "../../lib/enrichment/ask-model";
import { enrichUserTransactions } from "../../lib/enrichment/run";
import { documented, jsonError, validate } from "../../lib/http";
import {
  matchingTransactionIds,
  ownedTransactionIds,
  searchTransactions,
} from "../../lib/transaction-query";
import { deleteTransactions } from "../../lib/transactions";
import { reconsider, unlinkTransfers } from "../../lib/transfers";
import { requireAuth, type AuthEnv } from "../../middleware/auth";
import { errorSchema } from "../../utils/error";

export const filterShape = {
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  q: z.string().trim().max(200).optional(),
  account: z.coerce.number().int().optional(),
  category: z.coerce.number().int().optional(),
  merchant: z.coerce.number().int().optional(),
  type: z.enum(["spending", "income", "transfer", "refund"]).optional(),
  review: z.enum(["true"]).optional(),
};

const searchQuerySchema = z.object({
  ...filterShape,
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const listedTransactionSchema = selectTransactionSchema.extend({
  kind: z.enum(TRANSACTION_KINDS),
  category_source: z.enum(CATEGORY_SOURCES).nullable(),
  locked_attributes: z.record(z.string(), z.boolean()),
  title: z.string(),
  counterparty: z.string().nullable(),
  other_account_id: z.number().int().nullable(),
  merchant: selectMerchantSchema.nullable(),
  tags: z.array(selectTagSchema),
});

const searchResultSchema = z.object({
  items: z.array(listedTransactionSchema),
  total: z.number(),
  spending: z.number(),
  income: z.number(),
  currency: z.string(),
});

/** Either a list of transactions, or everything that matches a search. */
const targetShape = {
  ids: z.array(z.number().int()).min(1).max(1000).optional(),
  filter: z.object(filterShape).optional(),
};
const hasOneTarget = (body: { ids?: unknown; filter?: unknown }) => !body.ids !== !body.filter;
const ONE_TARGET = "Pass either ids or filter";

/** What a bulk change overwrote, so it can be put back. */
const snapshotSchema = z.object({
  id: z.number().int(),
  category_id: z.number().int().nullable(),
  category_source: z.enum(CATEGORY_SOURCES).nullable(),
  rule_id: z.number().int().nullable().optional(),
  merchant_id: z.number().int().nullable(),
  merchant_by_rule: z.boolean().optional(),
  merchant_before_rule: z.number().int().nullable().optional(),
  kind: z.enum(TRANSACTION_KINDS),
  reviewed_at: z.coerce.date().nullable(),
});

const bulkSchema = z
  .object({
    ...targetShape,
    category_id: z.number().int().nullable().optional(),
    merchant_id: z.number().int().nullable().optional(),
    kind: z.enum(TRANSACTION_KINDS).optional(),
    /** Also use this category for other unreviewed payments at the same merchants. */
    apply_to_similar: z.boolean().default(false),
  })
  .refine(hasOneTarget, ONE_TARGET);

const bulkDeleteSchema = z
  .object({
    ...targetShape,
    /** Take the amounts out of the account balance as well. */
    update_balance: z.boolean().default(true),
  })
  .refine(hasOneTarget, ONE_TARGET);

const importSchema = z.object({
  account_id: z.number().int(),
  /** Add the imported amounts to the account balance. Off for past statements. */
  update_balance: z.boolean().default(false),
  rows: z
    .array(
      z.object({
        date: z.iso.date(),
        amount: z.number().refine((value) => value !== 0, "Amount can't be zero"),
        description: z.string().trim().min(1).max(1000),
      }),
    )
    .min(1)
    .max(5000),
});

const INSERT_CHUNK = 500;

/** List, bulk edit, import and enrichment. Mounted ahead of the `/:id` routes. */
export const transactionToolRoutes = new Hono<AuthEnv>()
  .use(requireAuth)
  .get(
    "/search",
    documented({
      tags: ["Transactions"],
      summary: "Search transactions",
      description: "One page of matching transactions, with totals for everything that matched",
      responses: { 200: searchResultSchema },
    }),
    validate("query", searchQuerySchema),
    async (c) => {
      const { limit, offset, review, ...filters } = c.req.valid("query");
      const user = c.get("user");
      return c.json(
        await searchTransactions(
          c.get("db"),
          user.id,
          user.currency ?? "EUR",
          { ...filters, review: review === "true" },
          { limit, offset },
        ),
        200,
      );
    },
  )
  .patch(
    "/bulk",
    documented({
      tags: ["Transactions"],
      summary: "Update several transactions",
      description: "Set the category, merchant or kind, and mark the transactions as reviewed",
      responses: {
        200: z.object({
          updated: z.number(),
          similar: z.number(),
          previous: z.array(snapshotSchema),
        }),
        404: errorSchema,
      },
    }),
    validate("json", bulkSchema),
    async (c) => {
      const body = c.req.valid("json");
      const user = c.get("user");
      const db = c.get("db");

      const ids = await targetIds(db, user.id, body);
      if (!ids) return jsonError(c, 404, "One or more transactions were not found");
      if (!ids.length) return c.json({ updated: 0, similar: 0, previous: [] }, 200);
      if (body.category_id != null) {
        const found = await db.query.category.findFirst({
          where: { id: body.category_id, user_id: user.id },
        });
        if (!found) return jsonError(c, 404, "Category not found");
      }
      if (body.merchant_id != null) {
        const found = await db.query.merchant.findFirst({
          where: { id: body.merchant_id, user_id: user.id },
        });
        if (!found) return jsonError(c, 404, "Merchant not found");
      }

      const now = new Date();
      const previous = await snapshot(db, inArray(transaction.id, ids));
      await db
        .update(transaction)
        .set({
          ...(body.category_id !== undefined
            ? { category_id: body.category_id, category_source: "user" as const, rule_id: null }
            : {}),
          ...(body.merchant_id !== undefined
            ? { merchant_id: body.merchant_id, merchant_by_rule: false, merchant_before_rule: null }
            : {}),
          ...(body.kind ? { kind: body.kind } : {}),
          reviewed_at: now,
          updated_at: now,
        })
        .where(inArray(transaction.id, ids));

      // What was the other side of a transfer may be ordinary income or spending after this.
      if (body.kind && body.kind !== "transfer") {
        await reconsider(db, user.id, await unlinkTransfers(db, ids));
      }

      let similar = 0;
      if (body.apply_to_similar && body.category_id != null) {
        const edited = await db
          .selectDistinct({
            merchantId: transaction.merchant_id,
            kind: transaction.kind,
            isSpending: sql<boolean>`${transaction.amount} < 0`,
          })
          .from(transaction)
          .where(inArray(transaction.id, ids));
        for (const item of edited) {
          if (item.merchantId == null) continue;
          const where = and(
            eq(transaction.merchant_id, item.merchantId),
            eq(transaction.kind, item.kind),
            isNull(transaction.reviewed_at),
            // A rule would take them straight back.
            or(isNull(transaction.category_source), ne(transaction.category_source, "rule")),
            item.isSpending ? sql`${transaction.amount} < 0` : sql`${transaction.amount} > 0`,
            inArray(
              transaction.account_id,
              db.select({ id: account.id }).from(account).where(eq(account.user_id, user.id)),
            ),
          );
          const rows = await snapshot(db, where);
          await db
            .update(transaction)
            .set({ category_id: body.category_id, category_source: "history", updated_at: now })
            .where(where);
          previous.push(...rows);
          similar += rows.length;
        }
      }

      return c.json({ updated: ids.length, similar, previous }, 200);
    },
  )
  .patch(
    "/bulk/restore",
    documented({
      tags: ["Transactions"],
      summary: "Undo a bulk change",
      description: "Put back the values returned as `previous` by a bulk update",
      responses: { 200: z.object({ restored: z.number() }), 404: errorSchema },
    }),
    validate("json", z.object({ previous: z.array(snapshotSchema).min(1).max(20_000) })),
    async (c) => {
      const { previous } = c.req.valid("json");
      const user = c.get("user");
      const db = c.get("db");
      const owned = new Set(
        await ownedTransactionIds(
          db,
          user.id,
          previous.map((item) => item.id),
        ),
      );
      const [categories, merchants, rules] = await Promise.all([
        db.query.category.findMany({ where: { user_id: user.id }, columns: { id: true } }),
        db.query.merchant.findMany({ where: { user_id: user.id }, columns: { id: true } }),
        db.query.rule.findMany({ where: { user_id: user.id }, columns: { id: true } }),
      ]);
      const ruleIds = new Set(rules.map((item) => item.id));
      const categoryIds = new Set(categories.map((item) => item.id));
      const merchantIds = new Set(merchants.map((item) => item.id));

      // Rows that go back to the same values are updated together.
      const groups = new Map<string, typeof previous>();
      for (const item of previous) {
        if (!owned.has(item.id)) continue;
        if (item.category_id != null && !categoryIds.has(item.category_id)) continue;
        if (item.merchant_id != null && !merchantIds.has(item.merchant_id)) continue;
        // The rule may be gone by now.
        const rule_id = item.rule_id != null && ruleIds.has(item.rule_id) ? item.rule_id : null;
        const merchant_before_rule =
          item.merchant_before_rule != null && merchantIds.has(item.merchant_before_rule)
            ? item.merchant_before_rule
            : null;
        const kept = { ...item, rule_id, merchant_before_rule };
        const key = JSON.stringify({ ...kept, id: 0 });
        groups.set(key, [...(groups.get(key) ?? []), kept]);
      }
      let restored = 0;
      await db.transaction(async (tx) => {
        for (const group of groups.values()) {
          const { id: _id, ...values } = group[0]!;
          await tx
            .update(transaction)
            .set({ ...values, updated_at: new Date() })
            .where(
              inArray(
                transaction.id,
                group.map((item) => item.id),
              ),
            );
          restored += group.length;
        }
      });
      // Links them again with the other side.
      if (previous.some((item) => item.kind === "transfer")) {
        await enrichUserTransactions(db, user.id);
      }
      return c.json({ restored }, 200);
    },
  )
  .post(
    "/bulk/delete",
    documented({
      tags: ["Transactions"],
      summary: "Delete several transactions",
      description:
        "Transactions that came from a bank are skipped, because they would be back with the next update",
      responses: { 200: z.object({ deleted: z.number(), skipped: z.number() }), 404: errorSchema },
    }),
    validate("json", bulkDeleteSchema),
    async (c) => {
      const body = c.req.valid("json");
      const user = c.get("user");
      const db = c.get("db");
      const ids = await targetIds(db, user.id, body);
      if (!ids) return jsonError(c, 404, "One or more transactions were not found");
      if (!ids.length) return c.json({ deleted: 0, skipped: 0 }, 200);

      const { deleted, skipped } = await deleteTransactions(db, user.id, ids, {
        updateBalance: body.update_balance,
      });
      return c.json({ deleted: deleted.length, skipped }, 200);
    },
  )
  .post(
    "/import",
    documented({
      tags: ["Transactions"],
      summary: "Import transactions",
      description:
        "Add rows from a bank statement. Rows already in the account are skipped, so overlapping statements are safe to import.",
      responses: {
        200: z.object({
          imported: z.number(),
          skipped: z.number(),
          ids: z.array(z.number()),
        }),
        404: errorSchema,
      },
    }),
    validate("json", importSchema),
    async (c) => {
      const body = c.req.valid("json");
      const user = c.get("user");
      const db = c.get("db");
      const target = await db.query.account.findFirst({
        where: { id: body.account_id, user_id: user.id },
      });
      if (!target) return jsonError(c, 404, "Account not found");

      const existing = await db
        .select({
          timestamp: transaction.timestamp,
          amount: transaction.amount,
          description: transaction.description,
        })
        .from(transaction)
        .where(eq(transaction.account_id, target.id));
      const remaining = new Map<string, number>();
      for (const row of existing) {
        const key = rowKey(
          row.timestamp.toISOString().slice(0, 10),
          Number(row.amount),
          row.description,
        );
        remaining.set(key, (remaining.get(key) ?? 0) + 1);
      }
      // Two identical coffees on one day are both kept; only rows we already have are skipped.
      const fresh = body.rows.filter((row) => {
        const key = rowKey(row.date, row.amount, row.description);
        const left = remaining.get(key) ?? 0;
        if (left > 0) remaining.set(key, left - 1);
        return left === 0;
      });

      const ids: number[] = [];
      await db.transaction(async (tx) => {
        for (let i = 0; i < fresh.length; i += INSERT_CHUNK) {
          const inserted = await tx
            .insert(transaction)
            .values(
              fresh.slice(i, i + INSERT_CHUNK).map((row) => ({
                account_id: target.id,
                amount: row.amount.toFixed(4),
                currency: target.currency,
                description: row.description,
                timestamp: new Date(parseUtcDate(row.date).getTime() + 12 * 60 * 60 * 1000),
              })),
            )
            .returning({ id: transaction.id });
          ids.push(...inserted.map((row) => row.id));
        }
        if (body.update_balance && target.institution_connection_id == null) {
          await changeBalance(
            tx,
            target.id,
            fresh.map((row) => ({ date: row.date, amount: row.amount.toFixed(4) })),
          );
        }
      });

      if (ids.length) {
        await enrichUserTransactions(db, user.id);
        await queueCategories(user.id);
      }
      return c.json({ imported: ids.length, skipped: body.rows.length - ids.length, ids }, 200);
    },
  )
  .post(
    "/enrich",
    documented({
      tags: ["Transactions"],
      summary: "Sort out transactions again",
      description:
        "Re-run merchant, category, transfer and refund detection. Reviewed transactions aren't changed.",
      responses: {
        200: z.object({
          updated: z.number(),
          transfers: z.number(),
          refunds: z.number(),
          recategorized: z.number(),
        }),
      },
    }),
    async (c) => {
      const result = await enrichUserTransactions(c.get("db"), c.get("user").id);
      await queueCategories(c.get("user").id);
      return c.json(result, 200);
    },
  );

/** The transactions a bulk request is about, or null when it names ones the user doesn't have. */
async function targetIds(
  db: Database,
  userId: string,
  { ids, filter }: { ids?: number[]; filter?: z.infer<z.ZodObject<typeof filterShape>> },
): Promise<number[] | null> {
  if (filter) {
    const { review, ...filters } = filter;
    return matchingTransactionIds(db, userId, { ...filters, review: review === "true" });
  }
  const owned = await ownedTransactionIds(db, userId, ids ?? []);
  return owned.length === new Set(ids).size ? owned : null;
}

function snapshot(db: Database, where: SQL | undefined) {
  return db
    .select({
      id: transaction.id,
      category_id: transaction.category_id,
      category_source: transaction.category_source,
      rule_id: transaction.rule_id,
      merchant_id: transaction.merchant_id,
      merchant_by_rule: transaction.merchant_by_rule,
      merchant_before_rule: transaction.merchant_before_rule,
      kind: transaction.kind,
      reviewed_at: transaction.reviewed_at,
    })
    .from(transaction)
    .where(where);
}

export type TransactionSnapshot = z.infer<typeof snapshotSchema>;

function rowKey(date: string, amount: number, description: string): string {
  return `${date}|${amount.toFixed(2)}|${description.replace(/\s+/g, " ").trim().toLowerCase()}`;
}

export type ListedTransaction = z.infer<typeof listedTransactionSchema>;
export type TransactionSearchResult = z.infer<typeof searchResultSchema>;
