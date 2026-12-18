import { and, eq, inArray, isNull, sql } from "drizzle-orm";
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
import { applyRulesToTransactions } from "../../lib/apply-rules";
import { parseUtcDate } from "../../lib/calendar-dates";
import { enrichUserTransactions } from "../../lib/enrichment/run";
import { documented, jsonError, validate } from "../../lib/http";
import { ownedTransactionIds, searchTransactions } from "../../lib/transaction-query";
import { requireAuth, type AuthEnv } from "../../middleware/auth";
import { errorSchema } from "../../utils/error";

const searchQuerySchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  q: z.string().trim().max(200).optional(),
  account: z.coerce.number().int().optional(),
  category: z.coerce.number().int().optional(),
  merchant: z.coerce.number().int().optional(),
  type: z.enum(["spending", "income", "transfer", "refund"]).optional(),
  review: z.enum(["true"]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const listedTransactionSchema = selectTransactionSchema.extend({
  kind: z.enum(TRANSACTION_KINDS),
  category_source: z.enum(CATEGORY_SOURCES).nullable(),
  locked_attributes: z.record(z.string(), z.boolean()),
  title: z.string(),
  counterparty: z.string().nullable(),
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

const bulkSchema = z.object({
  ids: z.array(z.number().int()).min(1).max(500),
  category_id: z.number().int().nullable().optional(),
  merchant_id: z.number().int().nullable().optional(),
  kind: z.enum(TRANSACTION_KINDS).optional(),
  /** Also use this category for other unreviewed payments at the same merchants. */
  apply_to_similar: z.boolean().default(false),
});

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
        200: z.object({ updated: z.number(), similar: z.number() }),
        404: errorSchema,
      },
    }),
    validate("json", bulkSchema),
    async (c) => {
      const body = c.req.valid("json");
      const user = c.get("user");
      const db = c.get("db");

      const ids = await ownedTransactionIds(db, user.id, body.ids);
      if (ids.length !== new Set(body.ids).size) {
        return jsonError(c, 404, "One or more transactions were not found");
      }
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
      await db
        .update(transaction)
        .set({
          ...(body.category_id !== undefined
            ? { category_id: body.category_id, category_source: "user" as const }
            : {}),
          ...(body.merchant_id !== undefined ? { merchant_id: body.merchant_id } : {}),
          ...(body.kind ? { kind: body.kind } : {}),
          reviewed_at: now,
          updated_at: now,
        })
        .where(inArray(transaction.id, ids));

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
          const rows = await db
            .update(transaction)
            .set({ category_id: body.category_id, category_source: "history", updated_at: now })
            .where(
              and(
                eq(transaction.merchant_id, item.merchantId),
                eq(transaction.kind, item.kind),
                isNull(transaction.reviewed_at),
                item.isSpending ? sql`${transaction.amount} < 0` : sql`${transaction.amount} > 0`,
                inArray(
                  transaction.account_id,
                  db.select({ id: account.id }).from(account).where(eq(account.user_id, user.id)),
                ),
              ),
            )
            .returning({ id: transaction.id });
          similar += rows.length;
        }
      }

      return c.json({ updated: ids.length, similar }, 200);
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
        200: z.object({ imported: z.number(), skipped: z.number() }),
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
        if (body.update_balance && fresh.length) {
          const change = fresh.reduce((sum, row) => sum + row.amount, 0);
          await tx
            .update(account)
            .set({
              value: sql`${account.value} + ${change.toFixed(4)}::numeric`,
              updated_at: new Date(),
            })
            .where(eq(account.id, target.id));
        }
      });

      if (ids.length) {
        await applyRulesToTransactions(db, user.id, ids);
        await enrichUserTransactions(db, user.id);
      }
      return c.json({ imported: ids.length, skipped: body.rows.length - ids.length }, 200);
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
    async (c) => c.json(await enrichUserTransactions(c.get("db"), c.get("user").id), 200),
  );

function rowKey(date: string, amount: number, description: string): string {
  return `${date}|${amount.toFixed(2)}|${description.replace(/\s+/g, " ").trim().toLowerCase()}`;
}

export type ListedTransaction = z.infer<typeof listedTransactionSchema>;
export type TransactionSearchResult = z.infer<typeof searchResultSchema>;
