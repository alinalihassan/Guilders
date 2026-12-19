import { Hono } from "hono";
import { z } from "zod";

import { CADENCES } from "../../db/schema/recurring";
import { getBudgets, setBudgets } from "../../lib/budgets";
import { daysBetweenUtc } from "../../lib/calendar-dates";
import { documented, idParamSchema, jsonError, successSchema, validate } from "../../lib/http";
import { createPlan, decide, updatePlan } from "../../lib/recurring-plans";
import {
  countNeedsReview,
  getCashFlow,
  getMonths,
  getRecurring,
  getSpendingPace,
} from "../../lib/transaction-query";
import { requireAuth, type AuthEnv } from "../../middleware/auth";
import { errorSchema } from "../../utils/error";
import { monthlyBudgetSchema } from "../category/types";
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

const budgetFigures = {
  spent: z.number(),
  upcoming: z.number().describe("Recurring payments still expected this month"),
};
const usual = z.number().describe("The middle one of the six full months before");
const budgetsSchema = z.object({
  currency: z.string(),
  total: z
    .object({ budget: z.number(), ...budgetFigures })
    .describe("A budget inside another one only counts once"),
  outside: z.object({ ...budgetFigures, usual }).describe("What isn't covered by any budget"),
  usual_income: z.number(),
  budgets: z.array(
    z.object({
      category_id: z.number(),
      within_id: z.number().nullable().describe("The category whose budget covers this one too"),
      budget: z.number(),
      ...budgetFigures,
      usual,
    }),
  ),
  others: z
    .array(z.object({ category_id: z.number().nullable(), ...budgetFigures, usual }))
    .describe("Spending without a budget, the usual largest first"),
});

const monthsSchema = z.object({
  currency: z.string(),
  months: z.array(z.object({ month: z.string(), income: z.number(), spending: z.number() })),
});

const spendingPaceSchema = z.object({
  currency: z.string(),
  month: z.array(z.number()),
  previous: z.array(z.number()),
  previous_so_far: z.number().nullable(),
});

const recurringSchema = z.object({
  key: z.string(),
  plan_id: z.number().nullable().describe("Set for the ones you added yourself"),
  merchant_id: z.number(),
  category_id: z.number().nullable(),
  currency: z.string(),
  cadence: z.enum(CADENCES),
  amount: z.number(),
  last_amount: z.number(),
  monthly_amount: z.number(),
  monthly_converted: z.number(),
  occurrences: z.number(),
  last_date: z.string().nullable(),
  next_date: z.string(),
  missed_date: z
    .string()
    .nullable()
    .describe("When a payment you added should have come again, but didn't"),
  status: z.enum(["detected", "confirmed"]),
  history: z.array(z.object({ transaction_id: z.number(), date: z.string(), amount: z.number() })),
});

const keySchema = z.object({ key: z.string() });
const planAmount = z
  .number()
  .min(-1e12)
  .max(1e12)
  .refine((amount) => Math.abs(amount) >= 0.0001, { message: "Amount can't be zero" })
  .describe("Negative for payments and positive for income");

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
        "Every category with a monthly budget, what was spent in it and what is still to come, including its subcategories. The one closest to its limit comes first. `others` has the categories without a budget and what usually goes there.",
      responses: { 200: budgetsSchema },
    }),
    validate("query", monthQuerySchema),
    async (c) => {
      const user = c.get("user");
      const { month } = c.req.valid("query");
      return c.json(await getBudgets(c.get("db"), user.id, user.currency ?? "EUR", month), 200);
    },
  )
  .put(
    "/budgets",
    documented({
      tags: ["Insights"],
      summary: "Set monthly budgets",
      description:
        "Only the categories you send change. `null` takes a budget away. Amounts are in your own currency.",
      responses: { 200: successSchema, 400: errorSchema, 404: errorSchema },
    }),
    validate(
      "json",
      z.object({
        budgets: z
          .array(z.object({ category_id: z.number().int(), budget: monthlyBudgetSchema }))
          .min(1)
          .max(500),
      }),
    ),
    async (c) => {
      await setBudgets(c.get("db"), c.get("user").id, c.req.valid("json").budgets);
      return c.json({ success: true }, 200);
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
      await decide(c.get("db"), c.get("user").id, keys, status);
      return c.json({ success: true }, 200);
    },
  )
  .post(
    "/recurring",
    documented({
      tags: ["Insights"],
      summary: "Add a recurring payment",
      description:
        "For what wasn't detected: a payment that was made only once so far, or one that is still to come. Later payments to the same merchant join it. Sending the same transaction again changes how often it repeats.",
      responses: { 201: keySchema, 400: errorSchema, 404: errorSchema },
    }),
    validate(
      "json",
      z.union([
        z.object({ transaction_id: z.number().int(), cadence: z.enum(CADENCES) }),
        z.object({
          merchant_id: z.number().int(),
          amount: planAmount,
          currency: z.string().length(3),
          cadence: z.enum(CADENCES),
          date: z.iso.date().describe("When it's next paid"),
        }),
      ]),
    ),
    async (c) => c.json(await createPlan(c.get("db"), c.get("user").id, c.req.valid("json")), 201),
  )
  .patch(
    "/recurring/:id",
    documented({
      tags: ["Insights"],
      summary: "Change a recurring payment you added",
      description:
        "`id` is the `plan_id`. Amount and date only matter until the first payment, which knows better.",
      responses: { 200: keySchema, 404: errorSchema },
    }),
    validate("param", idParamSchema),
    validate(
      "json",
      z
        .object({
          cadence: z.enum(CADENCES).optional(),
          amount: planAmount.optional(),
          date: z.iso.date().optional(),
        })
        .refine((changes) => Object.values(changes).some((value) => value !== undefined), {
          message: "Nothing to change",
        }),
    ),
    async (c) =>
      c.json(
        await updatePlan(
          c.get("db"),
          c.get("user").id,
          c.req.valid("param").id,
          c.req.valid("json"),
        ),
        200,
      ),
  );
