import { z } from "zod";

import { SYNC_STATUSES } from "../../db/schema/institution-connections";
import type { InstitutionConnection as DbInstitutionConnection } from "../../db/schema/institution-connections";
import type { Institution } from "../../db/schema/institutions";
import type { ProviderConnection } from "../provider-connection/types";

export const institutionConnectionWithRelationsSchema = z.object({
  id: z.number(),
  institution_id: z.number(),
  provider_connection_id: z.number(),
  connection_id: z.string().nullable(),
  broken: z.boolean(),
  sync_status: z
    .enum(SYNC_STATUSES)
    .nullable()
    .describe("How the last update went, or that one is on its way"),
  sync_error: z.string().nullable().describe("What went wrong last time, in words"),
  last_synced_at: z.union([z.string(), z.date()]).nullable(),
  created_at: z.union([z.string(), z.date()]),
  institution: z.object({
    id: z.number(),
    name: z.string(),
    logo_url: z.string(),
    country: z.string().nullable(),
    enabled: z.boolean(),
  }),
  provider_connection: z
    .object({
      id: z.number(),
      provider_id: z.number(),
      user_id: z.string(),
    })
    .nullable(),
});

export type InstitutionConnection = Omit<DbInstitutionConnection, "sync_changed_at"> & {
  institution: Institution;
  provider_connection: Omit<ProviderConnection, "has_key"> | null;
};

export type InstitutionConnections = InstitutionConnection[];
