import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  numeric,
  pgTable,
  serial,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { createSelectSchema } from "drizzle-orm/zod";

import { account } from "./accounts";
import { currency } from "./currencies";

/**
 * One purchase or sale. It belongs to the investment account, not to the holding, because a
 * holding disappears once everything is sold and what it earned should stay.
 */
export const trade = pgTable(
  "trade",
  {
    id: serial("id").primaryKey(),
    /** The investment account, or the holding itself when it isn't in one. */
    account_id: integer("account_id")
      .notNull()
      .references(() => account.id, { onDelete: "cascade", onUpdate: "cascade" }),
    /** Empty once the holding is gone. */
    holding_id: integer("holding_id").references(() => account.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    /** Tells holdings in one account apart: the provider's own name for it, or the ticker. */
    symbol: varchar("symbol", { length: 60 }).notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    /** A picture of the share this is about. */
    image: varchar("image", { length: 1024 }),
    traded_at: timestamp("traded_at", { withTimezone: true }).notNull(),
    /** More than zero for a purchase, less for a sale. */
    units: numeric("units", { precision: 19, scale: 8 }).notNull(),
    /** What was paid or received in total, costs included. Never negative. */
    amount: numeric("amount", { precision: 19, scale: 4 }).notNull(),
    /** The part of `amount` that went to the broker and taxes. */
    fee: numeric("fee", { precision: 19, scale: 4 }).notNull().default("0"),
    /** What a sale earned over what was paid for those units. Empty when that isn't known. */
    realized_gain: numeric("realized_gain", { precision: 19, scale: 4 }),
    currency: varchar("currency", { length: 3 })
      .notNull()
      .references(() => currency.code),
    provider_trade_id: varchar("provider_trade_id", { length: 255 }),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("trade_account_idx").on(table.account_id, table.traded_at),
    index("trade_holding_idx").on(table.holding_id),
    uniqueIndex("trade_provider_unique").on(table.account_id, table.provider_trade_id),
    check("trade_units_not_zero", sql`${table.units} <> 0`),
    check("trade_amount_not_negative", sql`${table.amount} >= 0`),
  ],
);

export type Trade = typeof trade.$inferSelect;
export type InsertTrade = typeof trade.$inferInsert;
export const selectTradeSchema = createSelectSchema(trade);
