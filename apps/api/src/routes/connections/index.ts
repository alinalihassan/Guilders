import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { institutionConnection } from "../../db/schema/institution-connections";
import { providerConnection } from "../../db/schema/provider-connections";
import { cleanupInstitutionConnectionDocuments } from "../../lib/cleanup-documents";
import { isProviderPaused, PAUSED_PROVIDER_MESSAGE } from "../../lib/features";
import { documented, idParamSchema, jsonError, successSchema, validate } from "../../lib/http";
import { syncConnection } from "../../lib/sync-jobs";
import { requireAuth, type AuthEnv } from "../../middleware/auth";
import { getProvider } from "../../providers";
import { EnableBankingError } from "../../providers/enablebanking/client";
import {
  connectEnableBanking,
  EnableBankingSetupError,
} from "../../providers/enablebanking/connect";
import { enableBankingRedirectUrl } from "../../providers/enablebanking/credentials";
import { connectLunchFlow, isInvalidLunchFlowKey } from "../../providers/lunchflow/connect";
import { Trading212Error } from "../../providers/trading212/client";
import { connectTrading212 } from "../../providers/trading212/connect";
import { API_KEY_PROVIDERS, type ProviderName } from "../../providers/types";
import { errorSchema } from "../../utils/error";
import {
  apiKeyConnectionResultSchema,
  apiKeyConnectionSchema,
  connectionResultSchema,
  createConnectionSchema,
  providerOnlySchema,
  reconnectSchema,
  refreshResultSchema,
  refreshSchema,
  syncSchema,
} from "./types";
import { parseId } from "./utils";

function connectWithKey(
  record: { id: number; name: string; logo_url: string },
  userId: string,
  { api_key: apiKey, api_secret: apiSecret = "" }: z.infer<typeof apiKeyConnectionSchema>,
) {
  const common = { userId, providerId: record.id };
  switch (record.name) {
    case "Trading212":
      return connectTrading212({ ...common, apiKey, apiSecret, logoUrl: record.logo_url });
    case "EnableBanking":
      return connectEnableBanking({
        ...common,
        app: { applicationId: apiKey, privateKey: apiSecret },
      });
    default:
      return connectLunchFlow({ ...common, apiKey, fallbackLogoUrl: record.logo_url });
  }
}

export const connectionsRoutes = new Hono<AuthEnv>()
  .use(requireAuth)
  .get(
    "/enable-banking",
    documented({
      tags: ["Connections"],
      summary: "Get Enable Banking setup details",
      description: "What to fill in when registering your own app at Enable Banking",
      responses: { 200: z.object({ redirect_url: z.string().nullable() }) },
    }),
    (c) => c.json({ redirect_url: enableBankingRedirectUrl() }, 200),
  )
  .post(
    "/",
    documented({
      tags: ["Connections"],
      summary: "Create provider connection",
      description: "Start provider connection flow for an institution",
      responses: {
        200: connectionResultSchema,
        400: errorSchema,
        404: errorSchema,
        500: errorSchema,
      },
    }),
    validate("json", createConnectionSchema),
    async (c) => {
      const body = c.req.valid("json");
      const user = c.get("user");
      const db = c.get("db");

      const providerId = parseId(body.provider_id);
      const institutionId = parseId(body.institution_id);
      if (!providerId || !institutionId) {
        return jsonError(c, 400, "Invalid provider_id or institution_id");
      }

      const providerRecord = await db.query.provider.findFirst({
        where: { id: providerId },
      });
      if (!providerRecord) return jsonError(c, 404, "Provider not found");
      if (isProviderPaused(providerRecord.name)) {
        return jsonError(c, 403, PAUSED_PROVIDER_MESSAGE);
      }

      const institutionRecord = await db.query.institution.findFirst({
        where: { id: institutionId },
      });
      if (!institutionRecord) return jsonError(c, 404, "Institution not found");

      try {
        const provider = getProvider(providerRecord.name as ProviderName);
        const result = await provider.connect({
          userId: user.id,
          institutionId: institutionRecord.id,
        });

        if (!result.success || !result.data?.redirectURI) {
          console.error("[Connections] create failed", {
            provider: providerRecord.name,
            userId: user.id,
            institutionId: institutionRecord.id,
            error: result.error,
          });
          return jsonError(c, 500, result.error || "Failed to create connection");
        }

        return c.json(result.data, 200);
      } catch (error) {
        return jsonError(
          c,
          500,
          error instanceof Error ? error.message : "Failed to create connection",
        );
      }
    },
  )
  .post(
    "/reconnect",
    documented({
      tags: ["Connections"],
      summary: "Reconnect provider connection",
      description: "Start provider reconnect flow for an existing account",
      responses: {
        200: connectionResultSchema,
        400: errorSchema,
        404: errorSchema,
        500: errorSchema,
      },
    }),
    validate("json", reconnectSchema),
    async (c) => {
      const body = c.req.valid("json");
      const user = c.get("user");
      const db = c.get("db");

      const providerId = parseId(body.provider_id);
      const institutionId = parseId(body.institution_id);
      const accountId = parseId(body.account_id);
      if (!providerId || !institutionId || !accountId) {
        return jsonError(c, 400, "Invalid provider_id, institution_id or account_id");
      }

      const providerRecord = await db.query.provider.findFirst({
        where: { id: providerId },
      });
      if (!providerRecord) return jsonError(c, 404, "Provider not found");
      if (isProviderPaused(providerRecord.name)) {
        return jsonError(c, 403, PAUSED_PROVIDER_MESSAGE);
      }

      const institutionRecord = await db.query.institution.findFirst({
        where: { id: institutionId },
      });
      if (!institutionRecord) return jsonError(c, 404, "Institution not found");

      const accountRecord = await db.query.account.findFirst({
        where: {
          id: accountId,
          user_id: user.id,
        },
      });
      if (!accountRecord?.institution_connection_id) {
        return jsonError(c, 404, "No existing connection found for account");
      }

      const existingConnection = await db.query.institutionConnection.findFirst({
        where: { id: accountRecord.institution_connection_id },
      });
      if (!existingConnection?.connection_id) {
        return jsonError(c, 404, "No existing connection found");
      }

      try {
        const provider = getProvider(providerRecord.name as ProviderName);
        const result = await provider.reconnect({
          userId: user.id,
          institutionId: institutionRecord.id,
          connectionId: existingConnection.connection_id,
        });

        if (!result.success || !result.data?.redirectURI) {
          return jsonError(c, 500, result.error || "Failed to reconnect connection");
        }

        return c.json(result.data, 200);
      } catch (error) {
        return jsonError(
          c,
          500,
          error instanceof Error ? error.message : "Failed to reconnect connection",
        );
      }
    },
  )
  .post(
    "/refresh",
    documented({
      tags: ["Connections"],
      summary: "Refresh provider connection",
      description:
        "Trigger provider-side auth refresh. May return a redirectURI for re-authentication.",
      responses: { 200: refreshResultSchema, 400: errorSchema, 404: errorSchema, 500: errorSchema },
    }),
    validate("json", refreshSchema),
    async (c) => {
      const body = c.req.valid("json");
      const user = c.get("user");
      const db = c.get("db");

      const providerId = parseId(body.provider_id);
      const institutionConnectionId = parseId(body.connection_id);
      if (!providerId || !institutionConnectionId) {
        return jsonError(c, 400, "Invalid provider_id or connection_id");
      }

      const providerRecord = await db.query.provider.findFirst({
        where: { id: providerId },
      });
      if (!providerRecord) return jsonError(c, 404, "Provider not found");
      if (isProviderPaused(providerRecord.name)) {
        return jsonError(c, 403, PAUSED_PROVIDER_MESSAGE);
      }

      const providerConn = await db.query.providerConnection.findFirst({
        where: {
          provider_id: providerId,
          user_id: user.id,
        },
      });
      if (!providerConn) {
        return jsonError(c, 404, "No existing provider connection found");
      }

      const connectionRecord = await db.query.institutionConnection.findFirst({
        where: {
          id: institutionConnectionId,
          provider_connection_id: providerConn.id,
        },
      });
      if (!connectionRecord?.connection_id) {
        return jsonError(c, 404, "Institution connection not found");
      }

      try {
        const provider = getProvider(providerRecord.name as ProviderName);
        const result = await provider.refreshConnection(connectionRecord.connection_id);
        if (!result.success) {
          return jsonError(c, 500, result.error || "Failed to refresh connection");
        }
        return c.json(
          {
            success: true,
            redirectURI: result.data?.redirectURI,
            type: result.data?.type,
          },
          200,
        );
      } catch (error) {
        return jsonError(
          c,
          500,
          error instanceof Error ? error.message : "Failed to refresh connection",
        );
      }
    },
  )
  .post(
    "/register",
    documented({
      tags: ["Connections"],
      summary: "Register provider user",
      description: "Create or update provider user secret for the current user",
      responses: {
        200: z.object({ secret: z.string() }),
        400: errorSchema,
        404: errorSchema,
        500: errorSchema,
      },
    }),
    validate("json", providerOnlySchema),
    async (c) => {
      const body = c.req.valid("json");
      const user = c.get("user");
      const db = c.get("db");

      const providerId = parseId(body.provider_id);
      if (!providerId) return jsonError(c, 400, "Invalid provider_id");

      const providerRecord = await db.query.provider.findFirst({
        where: { id: providerId },
      });
      if (!providerRecord) return jsonError(c, 404, "Provider not found");
      if (API_KEY_PROVIDERS.includes(providerRecord.name as ProviderName)) {
        return jsonError(c, 400, "Connect this provider with an API key");
      }

      try {
        const provider = getProvider(providerRecord.name as ProviderName);
        const result = await provider.registerUser(user.id);
        if (!result.success || !result.data?.userSecret) {
          console.error("[Connections] register failed", {
            provider: providerRecord.name,
            userId: user.id,
            error: result.error,
          });
          return jsonError(c, 500, result.error || "Failed to register with provider");
        }

        const existing = await db.query.providerConnection.findFirst({
          where: { user_id: user.id, provider_id: providerId },
        });

        if (existing) {
          await db
            .update(providerConnection)
            .set({ secret: result.data.userSecret })
            .where(eq(providerConnection.id, existing.id));
        } else {
          await db.insert(providerConnection).values({
            user_id: user.id,
            provider_id: providerId,
            secret: result.data.userSecret,
          });
        }

        return c.json({ secret: result.data.userSecret }, 200);
      } catch (error) {
        return jsonError(
          c,
          500,
          error instanceof Error ? error.message : "Failed to register provider",
        );
      }
    },
  )
  .post(
    "/deregister",
    documented({
      tags: ["Connections"],
      summary: "Deregister provider user",
      description: "Remove provider user and local connection records",
      responses: { 200: successSchema, 400: errorSchema, 404: errorSchema, 500: errorSchema },
    }),
    validate("json", providerOnlySchema),
    async (c) => {
      const body = c.req.valid("json");
      const user = c.get("user");
      const db = c.get("db");

      const providerId = parseId(body.provider_id);
      if (!providerId) return jsonError(c, 400, "Invalid provider_id");

      const providerRecord = await db.query.provider.findFirst({
        where: { id: providerId },
      });
      if (!providerRecord) return jsonError(c, 404, "Provider not found");

      const existing = await db.query.providerConnection.findFirst({
        where: {
          user_id: user.id,
          provider_id: providerId,
        },
      });
      if (!existing) return c.json({ success: true }, 200);

      try {
        const provider = getProvider(providerRecord.name as ProviderName);
        const result = await provider.deregisterUser(user.id);
        if (!result.success) {
          return jsonError(c, 500, result.error || "Failed to deregister provider user");
        }

        const connectionsToDelete = await db.query.institutionConnection.findMany({
          where: { provider_connection_id: existing.id },
        });

        await Promise.all(
          connectionsToDelete.map((conn) => cleanupInstitutionConnectionDocuments(db, conn.id)),
        );

        await db
          .delete(institutionConnection)
          .where(eq(institutionConnection.provider_connection_id, existing.id));

        await db
          .delete(providerConnection)
          .where(
            and(
              eq(providerConnection.provider_id, providerId),
              eq(providerConnection.user_id, user.id),
            ),
          );

        return c.json({ success: true }, 200);
      } catch (error) {
        return jsonError(
          c,
          500,
          error instanceof Error ? error.message : "Failed to deregister provider user",
        );
      }
    },
  )
  .post(
    "/api-key",
    documented({
      tags: ["Connections"],
      summary: "Connect with a personal API key",
      description:
        "Save your own Lunch Flow, Trading 212 or Enable Banking key and bring those accounts in",
      responses: {
        200: apiKeyConnectionResultSchema,
        400: errorSchema,
        404: errorSchema,
        500: errorSchema,
      },
    }),
    validate("json", apiKeyConnectionSchema),
    async (c) => {
      const body = c.req.valid("json");
      const user = c.get("user");
      const db = c.get("db");

      const providerId = parseId(body.provider_id);
      if (!providerId) return jsonError(c, 400, "Invalid provider_id");

      const providerRecord = await db.query.provider.findFirst({
        where: { id: providerId },
      });
      if (!providerRecord) return jsonError(c, 404, "Provider not found");
      if (!API_KEY_PROVIDERS.includes(providerRecord.name as ProviderName)) {
        return jsonError(c, 400, "This provider does not accept an API key");
      }

      try {
        const result = await connectWithKey(providerRecord, user.id, body);
        return c.json({ success: true, ...result }, 200);
      } catch (error) {
        if (error instanceof EnableBankingSetupError) return jsonError(c, 400, error.message);
        if (error instanceof EnableBankingError) return jsonError(c, 500, error.message);
        if (error instanceof Trading212Error) {
          return jsonError(c, error.status < 429 ? 400 : 500, error.message);
        }
        if (isInvalidLunchFlowKey(error)) {
          return jsonError(c, 400, "Invalid Lunch Flow API key");
        }
        console.error("[Connections] api key failed", { provider: providerRecord.name, error });
        return jsonError(c, 500, "Something went wrong while connecting. Try again later.");
      }
    },
  )
  .delete(
    "/institution/:id",
    documented({
      tags: ["Connections"],
      summary: "Disconnect one institution",
      description: "Gives the access back and deletes the accounts that came from it",
      responses: { 200: successSchema, 404: errorSchema },
    }),
    validate("param", idParamSchema),
    async (c) => {
      const { id } = c.req.valid("param");
      const db = c.get("db");
      const found = await db.query.institutionConnection.findFirst({
        where: { id, providerConnection: { user_id: c.get("user").id } },
        with: { providerConnection: { with: { provider: true } } },
      });
      const name = found?.providerConnection?.provider?.name;
      if (!found || !name) return jsonError(c, 404, "Connection not found");

      if (name === "EnableBanking" && found.connection_id) {
        await getProvider(name).deregisterUser(c.get("user").id, {
          userSecret: found.providerConnection?.secret ?? undefined,
          connectionIds: [found.connection_id],
        });
      }
      await cleanupInstitutionConnectionDocuments(db, id);
      await db.delete(institutionConnection).where(eq(institutionConnection.id, id));
      // For these the key is only there for this one connection.
      if (name !== "EnableBanking") {
        const left = await db.query.institutionConnection.findFirst({
          where: { provider_connection_id: found.provider_connection_id },
        });
        if (!left) {
          await db
            .delete(providerConnection)
            .where(eq(providerConnection.id, found.provider_connection_id));
        }
      }
      return c.json({ success: true }, 200);
    },
  )
  .post(
    "/sync",
    documented({
      tags: ["Connections"],
      summary: "Update an account now",
      description:
        "Brings in the latest balances and transactions of the connection an account belongs to",
      responses: {
        200: successSchema,
        400: errorSchema,
        403: errorSchema,
        404: errorSchema,
        409: errorSchema,
        500: errorSchema,
      },
    }),
    validate("json", syncSchema),
    async (c) => {
      const body = c.req.valid("json");
      const user = c.get("user");
      const db = c.get("db");

      const accountId = parseId(body.account_id);
      if (!accountId) {
        return jsonError(c, 400, "Invalid account_id");
      }

      const accountRecord = await db.query.account.findFirst({
        where: { id: accountId, user_id: user.id },
        with: {
          institutionConnection: { with: { providerConnection: { with: { provider: true } } } },
        },
      });
      const connection = accountRecord?.institutionConnection;
      const providerName = connection?.providerConnection?.provider?.name as
        | ProviderName
        | undefined;
      if (!connection || !providerName) return jsonError(c, 404, "Synced account not found");
      if (isProviderPaused(providerName)) return jsonError(c, 403, PAUSED_PROVIDER_MESSAGE);

      const outcome = await syncConnection({
        providerName,
        userId: user.id,
        institutionConnectionId: connection.id,
      });
      if (outcome.status === "skipped") {
        return jsonError(c, 409, "This account is already being updated");
      }
      if (outcome.status === "failed") return jsonError(c, 500, outcome.message);
      return c.json({ success: true }, 200);
    },
  );
