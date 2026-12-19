import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-orm/zod";

import { institution } from "./institutions";
import { providerConnection } from "./provider-connections";

export const SYNC_STATUSES = ["queued", "running", "done", "failed"] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

export const institutionConnection = pgTable(
  "institution_connection",
  {
    id: serial("id").primaryKey(),
    broken: boolean("broken").notNull().default(false),
    connection_id: varchar("connection_id", { length: 255 }),
    created_at: timestamp("created_at").notNull().defaultNow(),
    institution_id: integer("institution_id")
      .notNull()
      .references(() => institution.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    provider_connection_id: integer("provider_connection_id")
      .notNull()
      .references(() => providerConnection.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    /** Empty until the first update. */
    sync_status: varchar("sync_status", { length: 20 }).$type<SyncStatus>(),
    /** When the status last changed, so an update that died halfway can be told from a slow one. */
    sync_changed_at: timestamp("sync_changed_at", { withTimezone: true }),
    /** What went wrong last time, in words for the user. */
    sync_error: varchar("sync_error", { length: 300 }),
    last_synced_at: timestamp("last_synced_at", { withTimezone: true }),
    /** Whether the past was read to its very start. Until then, new rows alone aren't enough. */
    history_complete: boolean("history_complete").notNull().default(false),
  },
  (table) => [
    index("institution_connection_institution_idx").on(table.institution_id),
    index("institution_connection_provider_idx").on(table.provider_connection_id),
    uniqueIndex("institution_connection_connection_id_idx").on(table.connection_id),
  ],
);

export type InstitutionConnection = typeof institutionConnection.$inferSelect;
export type InsertInstitutionConnection = typeof institutionConnection.$inferInsert;

export const selectInstitutionConnectionSchema = createSelectSchema(institutionConnection);
export const insertInstitutionConnectionSchema = createInsertSchema(institutionConnection);
