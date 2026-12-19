import {
  date,
  integer,
  numeric,
  pgTable,
  primaryKey,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

import { account } from "./accounts";

/**
 * `recorded` is what an account was worth at the end of a day, written down by itself.
 * `stated` is what the user says it was worth, and is never overwritten by the other.
 */
export const BALANCE_SOURCES = ["recorded", "stated"] as const;
export type BalanceSource = (typeof BALANCE_SOURCES)[number];

export const accountBalance = pgTable(
  "account_balance",
  {
    account_id: integer("account_id")
      .notNull()
      .references(() => account.id, { onDelete: "cascade", onUpdate: "cascade" }),
    date: date("date").notNull(),
    value: numeric("value", { precision: 19, scale: 4 }).notNull(),
    /** How many shares or coins there were, for accounts that count them. */
    units: numeric("units", { precision: 19, scale: 8 }),
    source: varchar("source", { length: 20 }).$type<BalanceSource>().notNull().default("recorded"),
    updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.account_id, table.date] })],
);

export type AccountBalance = typeof accountBalance.$inferSelect;
