import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-orm/zod";
import { z } from "zod";

import { account } from "./accounts";
import { category } from "./categories";
import { currency } from "./currencies";
import { merchant } from "./merchants";
import { rule } from "./rules";

/**
 * - `standard`: spending when the amount is negative, income when it is positive
 * - `transfer`: money moved between the user's own accounts; counts as neither
 * - `refund`: money returned to the user; lowers spending in its category
 */
export const TRANSACTION_KINDS = ["standard", "transfer", "refund"] as const;
export type TransactionKind = (typeof TRANSACTION_KINDS)[number];

/**
 * What decided the category. `user`, `exception` and `rule` are never overwritten automatically.
 * An `exception` is the user's choice for one payment, which says nothing about the shop.
 */
export const CATEGORY_SOURCES = ["user", "exception", "rule", "history", "known", "ai"] as const;
export type CategorySource = (typeof CATEGORY_SOURCES)[number];

export const transaction = pgTable(
  "transaction",
  {
    account_id: integer("account_id")
      .notNull()
      .references(() => account.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    amount: numeric("amount", { precision: 19, scale: 4 }).notNull(),
    category_id: integer("category_id").references(() => category.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    category_source: varchar("category_source", { length: 20 }).$type<CategorySource>(),
    /** The rule that chose the category, while `category_source` is `rule`. */
    rule_id: integer("rule_id").references(() => rule.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    kind: varchar("kind", { length: 20 }).$type<TransactionKind>().notNull().default("standard"),
    /** Set once the user has checked or corrected this transaction. */
    reviewed_at: timestamp("reviewed_at"),
    merchant_id: integer("merchant_id").references(() => merchant.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    /** Whether a rule gave it this merchant. `merchant_before_rule` is the one it had. */
    merchant_by_rule: boolean("merchant_by_rule").notNull().default(false),
    merchant_before_rule: integer("merchant_before_rule").references(() => merchant.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    created_at: timestamp("created_at").notNull().defaultNow(),
    currency: varchar("currency", { length: 3 })
      .notNull()
      .references(() => currency.code),
    description: text("description").notNull(),
    notes: text("notes").notNull().default(""),
    documents: varchar("documents", { length: 255 }).array(),
    id: serial("id").primaryKey(),
    /** A picture that says more than the merchant's, such as the share a dividend came from. */
    image: varchar("image", { length: 1024 }),
    locked_attributes: jsonb("locked_attributes")
      .$type<Record<string, boolean>>()
      .notNull()
      .default({}),
    provider_transaction_id: varchar("provider_transaction_id", {
      length: 255,
    }),
    timestamp: timestamp("timestamp", { withTimezone: true }).notNull(),
    updated_at: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("transaction_account_timestamp_idx").on(table.account_id, table.timestamp),
    // The same payment from the bank can't be in an account twice.
    uniqueIndex("transaction_provider_unique").on(table.account_id, table.provider_transaction_id),
    index("transaction_category_idx").on(table.category_id),
    index("transaction_merchant_idx").on(table.merchant_id),
    index("transaction_rule_idx").on(table.rule_id),
    index("transaction_currency_idx").on(table.currency),
    index("transaction_timestamp_idx").on(table.timestamp),
  ],
);

export type Transaction = typeof transaction.$inferSelect;
export type InsertTransaction = typeof transaction.$inferInsert;

export const selectTransactionSchema = createSelectSchema(transaction);
export const insertTransactionSchema = createInsertSchema(transaction, {
  timestamp: z.iso.datetime(),
});
