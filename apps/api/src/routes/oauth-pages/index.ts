import { eq } from "drizzle-orm";
import { Hono } from "hono";

import { oauthClient } from "../../db/schema/auth";
import { createDb } from "../../lib/db";

const buildDashboardUrl = (path: "/oauth/sign-in" | "/oauth/consent", query: string) => {
  const base = `${process.env.DASHBOARD_URL}${path}`;
  return query ? `${base}?${query}` : base;
};

/**
 * What the dashboard shows about the client, and the signed query in one piece as `oauth_query`.
 * The dashboard's router rewrites parameters that repeat, which would break the signature.
 */
const toDashboardQuery = async (searchParams: URLSearchParams) => {
  const query = new URLSearchParams(searchParams);
  query.set("oauth_query", searchParams.toString());

  const clientId = searchParams.get("client_id");
  if (!clientId) return query.toString();

  const db = createDb();
  const [client] = await db
    .select({
      name: oauthClient.name,
      uri: oauthClient.uri,
    })
    .from(oauthClient)
    .where(eq(oauthClient.clientId, clientId))
    .limit(1);

  if (client?.name) {
    query.set("client_name", client.name);
  }
  if (client?.uri) {
    query.set("client_uri", client.uri);
  }

  return query.toString();
};

export const oauthPagesRoutes = new Hono()
  .get("/oauth/sign-in", async (c) => {
    const url = new URL(c.req.url);
    const query = await toDashboardQuery(url.searchParams);
    return c.redirect(buildDashboardUrl("/oauth/sign-in", query), 302);
  })
  .get("/oauth/consent", async (c) => {
    const url = new URL(c.req.url);
    const query = await toDashboardQuery(url.searchParams);
    return c.redirect(buildDashboardUrl("/oauth/consent", query), 302);
  });
