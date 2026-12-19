import { sql } from "drizzle-orm";
import { check, integer, pgTable, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { transaction } from "./transactions";

/** The two sides of money moved between the user's own accounts. */
export const transfer = pgTable(
  "transfer",
  {
    outflow_id: integer("outflow_id")
      .primaryKey()
      .references(() => transaction.id, { onDelete: "cascade", onUpdate: "cascade" }),
    inflow_id: integer("inflow_id")
      .notNull()
      .references(() => transaction.id, { onDelete: "cascade", onUpdate: "cascade" }),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("transfer_inflow_unique").on(table.inflow_id),
    check("transfer_two_sides", sql`${table.outflow_id} <> ${table.inflow_id}`),
  ],
);

export type Transfer = typeof transfer.$inferSelect;
