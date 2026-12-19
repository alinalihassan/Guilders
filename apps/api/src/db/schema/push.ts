import { boolean, index, pgTable, serial, text, timestamp, varchar } from "drizzle-orm/pg-core";

import { user } from "./auth";

/** A phone that wants to hear about new payments. The token is Expo's name for the device. */
export const pushToken = pgTable(
  "push_token",
  {
    id: serial("id").primaryKey(),
    user_id: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade", onUpdate: "cascade" }),
    /** One device belongs to whoever signed in on it last. */
    token: varchar("token", { length: 255 }).notNull().unique(),
    platform: varchar("platform", { length: 10 }).$type<"ios" | "android">().notNull(),
    /** Off while the app hides amounts: a lock screen is read by others too. */
    show_amounts: boolean("show_amounts").notNull().default(true),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("push_token_user_idx").on(table.user_id)],
);
