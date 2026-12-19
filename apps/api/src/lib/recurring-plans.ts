import { and, eq, inArray } from "drizzle-orm";

import { account } from "../db/schema/accounts";
import { merchant } from "../db/schema/merchants";
import { type Cadence, recurringDecision, recurringPlan } from "../db/schema/recurring";
import { transaction } from "../db/schema/transactions";
import { utcDateKey } from "./calendar-dates";
import type { Database } from "./db";
import { planKey } from "./enrichment/recurring";
import { ServiceError } from "./service-error";

/** What the user says about recurring payments, from the API or an assistant, goes through here. */

export type NewPlan = { cadence: Cadence } & (
  | { transaction_id: number }
  | {
      merchant_id: number;
      /** Negative for payments and positive for income. */
      amount: number;
      currency: string;
      /** yyyy-mm-dd, when it's next paid */
      date: string;
    }
);

/** Says that a payment repeats, or that one is coming. Saying it again changes how often. */
export async function createPlan(db: Database, userId: string, plan: NewPlan) {
  if (!("transaction_id" in plan)) {
    const [own] = await db
      .select({ id: merchant.id })
      .from(merchant)
      .where(and(eq(merchant.id, plan.merchant_id), eq(merchant.user_id, userId)));
    if (!own) throw new ServiceError(404, "Merchant not found");
    return insert(db, { ...plan, user_id: userId, amount: plan.amount.toFixed(4) });
  }

  const { transaction_id, cadence } = plan;
  const [payment] = await db
    .select({
      merchant_id: transaction.merchant_id,
      amount: transaction.amount,
      currency: transaction.currency,
      kind: transaction.kind,
      timestamp: transaction.timestamp,
    })
    .from(transaction)
    .innerJoin(account, eq(transaction.account_id, account.id))
    .where(and(eq(transaction.id, transaction_id), eq(account.user_id, userId)));
  if (!payment) throw new ServiceError(404, "Transaction not found");
  if (payment.merchant_id == null) {
    throw new ServiceError(
      400,
      "Give this payment a merchant first, so the next one is recognised",
    );
  }
  if (payment.kind !== "standard" || Number(payment.amount) === 0) {
    throw new ServiceError(400, "Only income and spending can repeat");
  }

  const [existing] = await db
    .update(recurringPlan)
    .set({ cadence })
    .where(and(eq(recurringPlan.user_id, userId), eq(recurringPlan.transaction_id, transaction_id)))
    .returning({ id: recurringPlan.id });
  if (existing) {
    const key = planKey(existing.id);
    await decide(db, userId, [key], "detected");
    return { key };
  }
  return insert(db, {
    user_id: userId,
    merchant_id: payment.merchant_id,
    transaction_id,
    cadence,
    amount: payment.amount,
    currency: payment.currency,
    date: utcDateKey(payment.timestamp),
  });
}

async function insert(db: Database, values: typeof recurringPlan.$inferInsert) {
  const [created] = await db
    .insert(recurringPlan)
    .values(values)
    .returning({ id: recurringPlan.id });
  return { key: planKey(created!.id) };
}

export async function updatePlan(
  db: Database,
  userId: string,
  id: number,
  changes: { cadence?: Cadence; amount?: number; date?: string },
) {
  const [updated] = await db
    .update(recurringPlan)
    .set({ ...changes, amount: changes.amount?.toFixed(4) })
    .where(and(eq(recurringPlan.id, id), eq(recurringPlan.user_id, userId)))
    .returning({ id: recurringPlan.id });
  if (!updated) throw new ServiceError(404, "Recurring payment not found");
  return { key: planKey(id) };
}

/** Answers whether payments repeat. `detected` takes an earlier answer back. */
export async function decide(
  db: Database,
  userId: string,
  keys: string[],
  status: "detected" | "confirmed" | "dismissed",
): Promise<void> {
  if (status === "detected") {
    await db
      .delete(recurringDecision)
      .where(and(eq(recurringDecision.user_id, userId), inArray(recurringDecision.key, keys)));
    return;
  }
  const updated_at = new Date();
  await db
    .insert(recurringDecision)
    .values([...new Set(keys)].map((key) => ({ user_id: userId, key, status, updated_at })))
    .onConflictDoUpdate({
      target: [recurringDecision.user_id, recurringDecision.key],
      set: { status, updated_at },
    });
}
