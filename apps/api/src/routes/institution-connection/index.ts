import { and, eq, getColumns } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { institutionConnection } from "../../db/schema/institution-connections";
import { institution } from "../../db/schema/institutions";
import { providerConnection } from "../../db/schema/provider-connections";
import { provider } from "../../db/schema/providers";
import type { Database } from "../../lib/db";
import { isProviderPaused, PAUSED_PROVIDER_MESSAGE } from "../../lib/features";
import { documented, idParamSchema, jsonError, successSchema, validate } from "../../lib/http";
import { queueSyncs } from "../../lib/sync-jobs";
import { requireAuth, type AuthEnv } from "../../middleware/auth";
import type { ProviderName } from "../../providers/types";
import { errorSchema } from "../../utils/error";
import { institutionConnectionWithRelationsSchema } from "./types";

const { secret: _secret, ...publicProviderConnection } = getColumns(providerConnection);
const {
  sync_changed_at: _changed,
  history_complete: _complete,
  ...publicConnection
} = getColumns(institutionConnection);

function connectionsOf(db: Database, userId: string, id?: number) {
  return db
    .select({
      ...publicConnection,
      institution,
      provider_connection: publicProviderConnection,
    })
    .from(institutionConnection)
    .innerJoin(institution, eq(institutionConnection.institution_id, institution.id))
    .innerJoin(
      providerConnection,
      eq(institutionConnection.provider_connection_id, providerConnection.id),
    )
    .where(
      and(
        eq(providerConnection.user_id, userId),
        id == null ? undefined : eq(institutionConnection.id, id),
      ),
    )
    .orderBy(institutionConnection.id);
}

export const institutionConnectionRoutes = new Hono<AuthEnv>()
  .use(requireAuth)
  .get(
    "/",
    documented({
      tags: ["Institution Connections"],
      summary: "Get all institution connections",
      description:
        "Retrieve all institution connections for the authenticated user with institution and provider details",
      responses: { 200: z.array(institutionConnectionWithRelationsSchema) },
    }),
    async (c) => c.json(await connectionsOf(c.get("db"), c.get("user").id), 200),
  )
  .get(
    "/:id",
    documented({
      tags: ["Institution Connections"],
      summary: "Get institution connection by ID",
      description: "Retrieve a specific institution connection by its ID with details",
      responses: { 200: institutionConnectionWithRelationsSchema, 404: errorSchema },
    }),
    validate("param", idParamSchema),
    async (c) => {
      const [found] = await connectionsOf(c.get("db"), c.get("user").id, c.req.valid("param").id);
      return found ? c.json(found, 200) : jsonError(c, 404, "Institution connection not found");
    },
  )
  .post(
    "/:id/sync",
    documented({
      tags: ["Institution Connections"],
      summary: "Update a connection now",
      description: "Puts an update in line. `sync_status` of the connection says how it goes.",
      responses: { 200: successSchema, 403: errorSchema, 404: errorSchema },
    }),
    validate("param", idParamSchema),
    async (c) => {
      const db = c.get("db");
      const user = c.get("user");
      const { id } = c.req.valid("param");
      const [found] = await connectionsOf(db, user.id, id);
      const [owner] = found
        ? await db
            .select({ name: provider.name })
            .from(provider)
            .where(eq(provider.id, found.provider_connection.provider_id))
        : [];
      if (!found || !owner) return jsonError(c, 404, "Institution connection not found");
      if (isProviderPaused(owner.name)) return jsonError(c, 403, PAUSED_PROVIDER_MESSAGE);
      await queueSyncs(db, [
        {
          providerName: owner.name as ProviderName,
          userId: user.id,
          institutionConnectionId: id,
        },
      ]);
      return c.json({ success: true }, 200);
    },
  );
