import { pgTable, primaryKey, text, timestamp, varchar } from "drizzle-orm/pg-core";

import { user } from "./auth";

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
