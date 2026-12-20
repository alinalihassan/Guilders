import { eq } from "drizzle-orm";
import { serializeSigned } from "hono/utils/cookie";
import { describe, expect, it } from "vitest";

import { session, user } from "../../src/db/schema/auth";
import { createDb } from "../../src/lib/db";
import { flushWaitUntil } from "../__mocks__/cloudflare-workers";
import { selfFetch, signUpTestUser } from "../helpers";

const DAY_MS = 24 * 60 * 60 * 1000;
const db = createDb();

async function cookieFor(token: string, secret = process.env.BETTER_AUTH_SECRET!) {
  return (await serializeSigned("better-auth.session_token", token, secret)).split(";")[0]!;
}
const getAccounts = (cookie: string) => selfFetch("/api/account", { headers: { cookie } });
const lastActive = async (id: string) =>
  (await db.select().from(user).where(eq(user.id, id)))[0]!.lastActiveAt;

describe("login with a cookie", () => {
  it("lets in who is signed in, and nobody after signing out", async () => {
    const { token, userId } = await signUpTestUser();
    const cookie = await cookieFor(token);
    await db.update(user).set({ lastActiveAt: new Date() }).where(eq(user.id, userId));
    expect((await getAccounts(cookie)).status).toBe(200);
    await db.delete(session).where(eq(session.token, token));
    expect((await getAccounts(cookie)).status).toBe(401);
  });

  it("refuses a cookie that someone else signed or that isn't signed", async () => {
    const { token, userId } = await signUpTestUser();
    await db.update(user).set({ lastActiveAt: new Date() }).where(eq(user.id, userId));
    expect((await getAccounts(await cookieFor(token, "another-secret"))).status).toBe(401);
    expect((await getAccounts(`better-auth.session_token=${token}`)).status).toBe(401);
  });

  it("refuses an expired session", async () => {
    const { token, userId } = await signUpTestUser();
    await db.update(user).set({ lastActiveAt: new Date() }).where(eq(user.id, userId));
    await db
      .update(session)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(session.token, token));
    expect((await getAccounts(await cookieFor(token))).status).toBe(401);
  });

  it("still writes down when someone was active, at most every five minutes", async () => {
    const { token, userId } = await signUpTestUser();
    const cookie = await cookieFor(token);
    const recently = new Date(Date.now() - 60_000);
    await db.update(user).set({ lastActiveAt: recently }).where(eq(user.id, userId));
    await getAccounts(cookie);
    await flushWaitUntil();
    expect(await lastActive(userId)).toEqual(recently);

    await db
      .update(user)
      .set({ lastActiveAt: new Date(Date.now() - 10 * 60_000) })
      .where(eq(user.id, userId));
    expect((await getAccounts(cookie)).status).toBe(200);
    await flushWaitUntil();
    expect((await lastActive(userId))!.getTime()).toBeGreaterThan(recently.getTime());
  });

  it("still renews a session that is more than a day old", async () => {
    const { token, userId } = await signUpTestUser();
    await db.update(user).set({ lastActiveAt: new Date() }).where(eq(user.id, userId));
    const almostOver = new Date(Date.now() + 2 * DAY_MS);
    await db.update(session).set({ expiresAt: almostOver }).where(eq(session.token, token));
    expect((await getAccounts(await cookieFor(token))).status).toBe(200);
    const [after] = await db.select().from(session).where(eq(session.token, token));
    expect(after!.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * DAY_MS);
  });
});
