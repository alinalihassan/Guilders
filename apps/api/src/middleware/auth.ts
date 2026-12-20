import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import type { Context } from "hono";
import { getSignedCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";

import { session as sessionTable, user as userTable } from "../db/schema/auth";
import { withAuth } from "../lib/auth";
import { createDb, type Database } from "../lib/db";
import { RATE_LIMIT_PERIOD_SECONDS, shouldEnforceApiRateLimit } from "./rate-limit";

const rateLimitExceededBody = {
  error: "rate_limit_exceeded",
  message: "Too many requests",
} as const;

type User = typeof userTable.$inferSelect;
type Session = typeof sessionTable.$inferSelect;
type Login = { user: User; session: Session };

export type AuthVariables = Login & { db: Database };

export type AuthEnv = {
  Variables: AuthVariables;
};

/** Better Auth's defaults: a login lasts a week and is renewed once it is a day old. */
const LOGIN_MS = 7 * 24 * 60 * 60 * 1000;
const RENEW_AFTER_MS = 24 * 60 * 60 * 1000;
/** Its default for writing down when someone was last active. */
const ACTIVE_EVERY_MS = 5 * 60 * 1000;

async function findLogin(db: Database, token: string): Promise<Login | null> {
  const [found] = await db
    .select({ session: sessionTable, user: userTable })
    .from(sessionTable)
    .innerJoin(userTable, eq(sessionTable.userId, userTable.id))
    .where(eq(sessionTable.token, token));
  return found && found.session.expiresAt > new Date() ? found : null;
}

/**
 * The login in the cookie, with one query. Null when there is more to do, such as renewing the
 * session or writing down that the user is active: Better Auth does that.
 */
async function readCookieLogin(c: Context, db: Database): Promise<Login | null> {
  const { BACKEND_URL, BETTER_AUTH_SECRET: secret } = process.env;
  if (!secret || c.req.header("x-api-key") || c.req.header("authorization")) return null;
  const token = await getSignedCookie(
    c,
    secret,
    "better-auth.session_token",
    BACKEND_URL?.startsWith("https://") ? "secure" : undefined,
  );
  const login = token ? await findLogin(db, token) : null;
  if (!login) return null;
  const now = Date.now();
  const isRenewalDue = login.session.expiresAt.getTime() - LOGIN_MS + RENEW_AFTER_MS <= now;
  const isActivityDue = now - (login.user.lastActiveAt?.getTime() ?? 0) >= ACTIVE_EVERY_MS;
  return isRenewalDue || isActivityDue ? null : login;
}

async function readLogin(c: Context, db: Database): Promise<Login | null> {
  const quick = await readCookieLogin(c, db);
  if (quick) return quick;
  const { headers } = c.req.raw;
  const found = await withAuth((auth) => auth.api.getSession({ headers }), db);
  if (found) return found as Login;
  const authorization = headers.get("authorization");
  return authorization?.startsWith("Bearer ") ? findLogin(db, authorization.slice(7)) : null;
}

/**
 * Authenticate via Better Auth session/API key or a raw session bearer token.
 * Applies the per-user rate limit when the caller is not using x-api-key.
 */
export const requireAuth = createMiddleware<AuthEnv>(async (c, next) => {
  const db = createDb();
  const login = await readLogin(c, db);
  if (!login) return c.json({ error: "Unauthorized" }, 401);

  if (!c.req.header("x-api-key") && env.RATE_LIMIT && shouldEnforceApiRateLimit()) {
    const { success } = await env.RATE_LIMIT.limit({ key: "user:" + login.user.id });
    if (!success) {
      c.header("Retry-After", String(RATE_LIMIT_PERIOD_SECONDS));
      return c.json(rateLimitExceededBody, 429);
    }
  }
  c.set("user", login.user);
  c.set("session", login.session);
  c.set("db", db);
  await next();
});
