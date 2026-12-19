import * as z from "zod/v4";

import { type Cadence, CADENCES } from "../../db/schema/recurring";
import { createDb } from "../../lib/db";
import { createPlan, decide } from "../../lib/recurring-plans";
import { ServiceError } from "../../lib/service-error";
import { attempt, makeTextPayload, type McpToolDefinition } from "./types";

type CreateRecurringInput = {
  cadence: Cadence;
  transaction_id?: number;
  merchant_id?: number;
  amount?: number;
  currency?: string;
  date?: string;
};

export const createRecurringTool: McpToolDefinition<CreateRecurringInput> = {
  name: "create_recurring",
  description:
    "Say that a payment repeats, such as a yearly subscription paid only once so far. Give the transaction_id of one payment, or when nothing was paid yet a merchant_id, amount, currency and date. Look at get_recurring first; most monthly payments are found by themselves.",
  requiredScope: "write",
  inputSchema: {
    cadence: z.enum(CADENCES),
    transaction_id: z.number().int().optional(),
    merchant_id: z.number().int().optional(),
    amount: z.number().optional().describe("Negative for payments, positive for income"),
    currency: z.string().length(3).optional(),
    date: z.iso.date().optional().describe("When it's next paid"),
  },
  handler: ({ cadence, transaction_id, merchant_id, amount, currency, date }, { userId }) =>
    attempt("add this recurring payment", async () => {
      if (transaction_id !== undefined) {
        return makeTextPayload(await createPlan(createDb(), userId, { cadence, transaction_id }));
      }
      if (merchant_id === undefined || !amount || !currency || !date) {
        throw new ServiceError(
          400,
          "Give a transaction_id, or a merchant_id, amount, currency and date",
        );
      }
      return makeTextPayload(
        await createPlan(createDb(), userId, { cadence, merchant_id, amount, currency, date }),
      );
    }),
};

export const stopRecurringTool: McpToolDefinition<{ key: string }> = {
  name: "stop_recurring",
  description:
    "Take something out of the recurring payments, because it was cancelled or never repeated. No transaction changes.",
  requiredScope: "write",
  inputSchema: { key: z.string().min(1).max(255).describe("The key from get_recurring") },
  handler: ({ key }, { userId }) =>
    attempt("stop this recurring payment", async () => {
      await decide(createDb(), userId, [key], "dismissed");
      return makeTextPayload({ stopped: key });
    }),
};
