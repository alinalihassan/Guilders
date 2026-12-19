import {
  date,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { currency } from "./currencies";
import { merchant } from "./merchants";
import { transaction } from "./transactions";

export const CADENCES = ["weekly", "monthly", "quarterly", "yearly"] as const;
export type Cadence = (typeof CADENCES)[number];

/** The user's verdict on a detected recurring payment. Detection itself is computed on read. */
export const recurringDecision = pgTable(
  "recurring_decision",
  {
    user_id: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade", onUpdate: "cascade" }),
    key: varchar("key", { length: 255 }).notNull(),
    status: varchar("status", { length: 20 }).$type<"confirmed" | "dismissed">().notNull(),
    updated_at: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.user_id, table.key] })],
);

/**
 * A payment the user says repeats, for what can't be detected: something paid only once so far, or
 * not paid yet. Which payments belong to it is worked out on read. Its key is `plan:<id>`.
 */
export const recurringPlan = pgTable(
  "recurring_plan",
  {
    id: serial("id").primaryKey(),
    user_id: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade", onUpdate: "cascade" }),
    /** Used when there is no payment. Otherwise the payment knows its merchant best. */
    merchant_id: integer("merchant_id").references(() => merchant.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    /** The payment it was made from. */
    transaction_id: integer("transaction_id").references(() => transaction.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    cadence: varchar("cadence", { length: 20 }).$type<Cadence>().notNull(),
    /** Negative for payments and positive for income. */
    amount: numeric("amount", { precision: 19, scale: 4 }).notNull(),
    currency: varchar("currency", { length: 3 })
      .notNull()
      .references(() => currency.code),
    /** Any day it falls on. The others follow from it. */
    date: date("date", { mode: "string" }).notNull(),
    created_at: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("recurring_plan_user_idx").on(table.user_id),
    index("recurring_plan_transaction_idx").on(table.transaction_id),
  ],
);
