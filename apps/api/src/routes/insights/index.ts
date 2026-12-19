import { and, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { recurringDecision } from "../../db/schema/recurring";
import { daysBetweenUtc } from "../../lib/calendar-dates";
import { documented, jsonError, successSchema, validate } from "../../lib/http";
import {
  countNeedsReview,
  getBudgets,
  getCashFlow,
  getMonths,
  getRecurring,
  getSpendingPace,
} from "../../lib/transaction-query";
import { requireAuth, type AuthEnv } from "../../middleware/auth";
import { errorSchema } from "../../utils/error";
import { filterShape } from "../transaction/tools";

const bucketSchema = z.object({
  id: z.number().nullable(),
  amount: z.number(),
  previous: z.number(),
  count: z.number(),
});

const cashFlowSchema = z.object({
  from: z.string(),
  to: z.string(),
  currency: z.string(),
  income: z.number(),
  spending: z.number(),
  previous_income: z.number(),
  previous_spending: z.number(),
  previous_complete: z
    .boolean()
    .describe("False when the data starts later than the period before, so comparing says little"),
  months: z.array(z.object({ month: z.string(), income: z.number(), spending: z.number() })),
  spending_categories: z.array(bucketSchema),
  income_categories: z.array(bucketSchema),
  merchants: z.array(bucketSchema),
});

const monthQuerySchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });

const budgetsSchema = z.object({
  currency: z.string(),
  budgets: z.array(z.object({ category_id: z.number(), budget: z.number(), spent: z.number() })),
});

const monthsSchema = z.object({
  currency: z.string(),
  months: z.array(z.object({ month: z.string(), income: z.number(), spending: z.number() })),
});

const spendingPaceSchema = z.object({
  currency: z.string(),
  month: z.array(z.number()),
  previous: z.array(z.number()),
});

const recurringSchema = z.object({
  key: z.string(),
  merchant_id: z.number(),
  category_id: z.number().nullable(),
  currency: z.string(),
  cadence: z.enum(["weekly", "monthly", "quarterly", "yearly"]),
  amount: z.number(),
  last_amount: z.number(),
  monthly_amount: z.number(),
  monthly_converted: z.number(),
  occurrences: z.number(),
  last_date: z.string(),
  next_date: z.string(),
  status: z.enum(["detected", "confirmed"]),
  history: z.array(z.object({ date: z.string(), amount: z.number() })),
});

export type CashFlow = z.infer<typeof cashFlowSchema>;
export type Budgets = z.infer<typeof budgetsSchema>;
export type SpendingPace = z.infer<typeof spendingPaceSchema>;
export type Months = z.infer<typeof monthsSchema>;
export type Recurring = z.infer<typeof recurringSchema>;

export const insightsRoutes = new Hono<AuthEnv>()
  .use(requireAuth)
  .get(
    "/cash-flow",
    documented({
      tags: ["Insights"],
      summary: "Get income and spending",
      description:
        "Income and spending by month, category and merchant, compared with the period before it. Ranges that start on the 1st are compared month for month. Transfers are left out and refunds lower spending.",
      responses: { 200: cashFlowSchema, 400: errorSchema },
    }),
    validate("query", z.object({ from: z.iso.date(), to: z.iso.date() })),
    async (c) => {
      const { from, to } = c.req.valid("query");
      if (from > to) return jsonError(c, 400, "'from' must not be after 'to'");
      if (daysBetweenUtc(from, to) > 366 * 10) return jsonError(c, 400, "Date range is too long");
      const user = c.get("user");
      return c.json(await getCashFlow(c.get("db"), user.id, user.currency ?? "EUR", from, to), 200);
    },
  )
  .get(
    "/spending-pace",
    documented({
      tags: ["Insights"],
      summary: "Compare spending with the month before",
      description:
        "What was spent up to each day of a month, and of the month before it. The first number is the 1st.",
      responses: { 200: spendingPaceSchema },
    }),
    validate("query", monthQuerySchema),
    async (c) => {
      const user = c.get("user");
      const { month } = c.req.valid("query");
      return c.json(
        await getSpendingPace(c.get("db"), user.id, user.currency ?? "EUR", month),
        200,
      );
    },
  )
  .get(
    "/months",
    documented({
      tags: ["Insights"],
      summary: "Get the last twelve months",
      description:
        "Income and spending by month for matching transactions, such as one category or merchant. A category includes its subcategories.",
      responses: { 200: monthsSchema },
    }),
    validate("query", z.object(filterShape).omit({ from: true, to: true })),
    async (c) => {
      const { review, ...filters } = c.req.valid("query");
      const user = c.get("user");
      return c.json(
        await getMonths(c.get("db"), user.id, user.currency ?? "EUR", {
          ...filters,
          review: review === "true",
        }),
        200,
      );
    },
  )
  .get(
    "/budgets",
    documented({
      tags: ["Insights"],
      summary: "Get monthly budgets",
      description:
        "Every category with a monthly budget and what was spent in it, including its subcategories. The one closest to its limit comes first.",
      responses: { 200: budgetsSchema },
    }),
    validate("query", monthQuerySchema),
    async (c) => {
      const user = c.get("user");
      const { month } = c.req.valid("query");
      return c.json(await getBudgets(c.get("db"), user.id, user.currency ?? "EUR", month), 200);
    },
  )
  .get(
    "/review-count",
    documented({
      tags: ["Insights"],
      summary: "Count transactions that need a category",
      responses: { 200: z.object({ count: z.number() }) },
    }),
    async (c) => c.json({ count: await countNeedsReview(c.get("db"), c.get("user").id) }, 200),
  )
  .get(
    "/recurring",
    documented({
      tags: ["Insights"],
      summary: "Get recurring payments",
      description: "Bills, subscriptions and income that repeat on a schedule",
      responses: { 200: z.array(recurringSchema) },
    }),
    async (c) => {
      const user = c.get("user");
      return c.json(await getRecurring(c.get("db"), user.id, user.currency ?? "EUR"), 200);
    },
  )
  .put(
    "/recurring",
    documented({
      tags: ["Insights"],
      summary: "Confirm or dismiss recurring payments",
      description: "`detected` takes an earlier answer back.",
      responses: { 200: successSchema },
    }),
    validate(
      "json",
      z.object({
        keys: z.array(z.string().min(1).max(255)).min(1).max(500),
        status: z.enum(["detected", "confirmed", "dismissed"]),
      }),
    ),
    async (c) => {
      const { keys, status } = c.req.valid("json");
      const user_id = c.get("user").id;
      const db = c.get("db");
      if (status === "detected") {
        await db
          .delete(recurringDecision)
          .where(and(eq(recurringDecision.user_id, user_id), inArray(recurringDecision.key, keys)));
        return c.json({ success: true }, 200);
      }
      const updated_at = new Date();
      await db
        .insert(recurringDecision)
        .values([...new Set(keys)].map((key) => ({ user_id, key, status, updated_at })))
        .onConflictDoUpdate({
          target: [recurringDecision.user_id, recurringDecision.key],
          set: { status, updated_at },
        });
      return c.json({ success: true }, 200);
    },
  );
