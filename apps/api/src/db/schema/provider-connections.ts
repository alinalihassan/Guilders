import {
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-orm/zod";
import { z } from "zod";

import { user } from "./auth";
import { provider } from "./providers";

export const providerConnection = pgTable(
  "provider_connection",
  {
    id: serial("id").primaryKey(),
    created_at: timestamp("created_at").notNull().defaultNow(),
    provider_id: integer("provider_id")
      .notNull()
      .references(() => provider.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    secret: text("secret"),
    updated_at: timestamp("updated_at").notNull().defaultNow(),
    user_id: varchar("user_id", { length: 255 })
      .notNull()
      .references(() => user.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
  },
  (table) => [
    index("provider_connection_user_idx").on(table.user_id),
    index("provider_connection_provider_idx").on(table.provider_id),
    uniqueIndex("provider_connection_provider_user_idx").on(table.provider_id, table.user_id),
  ],
);

export type ProviderConnection = typeof providerConnection.$inferSelect;
export type InsertProviderConnection = typeof providerConnection.$inferInsert;

/** What leaves the API. The secret is a key to someone's bank or broker, so it never does. */
export const selectProviderConnectionSchema = createSelectSchema(providerConnection)
  .omit({ secret: true })
  .extend({ has_key: z.boolean() });
export const insertProviderConnectionSchema = createInsertSchema(providerConnection);
