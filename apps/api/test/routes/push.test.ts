import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { currency } from "../../src/db/schema/currencies";
import { provider } from "../../src/db/schema/providers";
import { pushToken } from "../../src/db/schema/push";
import { createDb } from "../../src/lib/db";
import { syncConnection } from "../../src/lib/sync-jobs";
import { connectLunchFlow } from "../../src/providers/lunchflow/connect";
import { authedFetch, resetTestDb, signUpTestUser, uniqueTestEmail } from "../helpers";

type Sent = { to: string; title: string; body: string; data: { url: string } };

let payments: object[] = [];
let sent: Sent[] = [];
let ticket: object = { status: "ok" };
const realFetch = globalThis.fetch;
const service = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname === "exp.host") {
    const messages = JSON.parse(String(init?.body)) as Sent[];
    sent.push(...messages);
    return Response.json({ data: messages.map(() => ticket) });
  }
  if (!url.hostname.includes("lunchflow")) return realFetch(input, init);
  if (url.pathname.endsWith("/balance")) {
    return Response.json({ balance: { amount: 100, currency: "EUR" } });
  }
  if (url.pathname.endsWith("/transactions")) return Response.json({ transactions: payments });
  return Response.json({
    accounts: [{ id: 1, name: "Checking", institution_name: "A Bank", currency: "EUR" }],
  });
});

const TOKEN = "ExponentPushToken[abcdefghijklmnopqrstuv]";

describe("Notifications", () => {
  let userId: string;
  let token: string;

  const register = (body: object, method = "PUT", as = token) =>
    authedFetch("/api/push-token", as, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const sync = async () => {
    sent = [];
    const account = await createDb().query.account.findFirst({ where: { user_id: userId } });
    await syncConnection({
      providerName: "LunchFlow",
      userId,
      institutionConnectionId: account!.institution_connection_id!,
    });
    return sent;
  };

  beforeAll(async () => {
    await resetTestDb();
    ({ userId, token } = await signUpTestUser(uniqueTestEmail("push")));
    const db = createDb();
    await db.insert(currency).values({ code: "EUR", name: "Euro" }).onConflictDoNothing();
    await db
      .insert(provider)
      .values({ id: 4, name: "LunchFlow", logo_url: "https://example.com/logo.png" })
      .onConflictDoNothing();
    vi.stubGlobal("fetch", service);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("only takes Expo push tokens", async () => {
    expect((await register({ token: "something else", platform: "ios" })).status).toBe(400);
    expect((await register({ token: TOKEN, platform: "ios" })).status).toBe(200);
  });

  it("says nothing about the payments a new connection starts with", async () => {
    payments = [{ id: "t1", amount: -4, date: "2026-12-01", description: "Corner Coffee" }];
    sent = [];
    await connectLunchFlow({ userId, providerId: 4, apiKey: "key", fallbackLogoUrl: "" });
    expect(sent).toHaveLength(0);
    expect(await sync()).toHaveLength(0);
  });

  it("names the one payment a sync brought in", async () => {
    payments.push({
      id: "t2",
      amount: -23.4,
      date: "2026-12-02",
      description: "Albert Heijn 1523",
    });
    const [message, ...rest] = await sync();
    expect(rest).toHaveLength(0);
    expect(message).toMatchObject({
      to: TOKEN,
      title: "Albert Heijn",
      body: "-€23.40 · Groceries",
    });
    expect(message!.data.url).toMatch(/^\/transaction\/\d+$/);
  });

  it("leaves the amount out for a device that hides amounts", async () => {
    await register({ token: TOKEN, platform: "ios", show_amounts: false });
    payments.push({ id: "t3", amount: -9.99, date: "2026-12-03", description: "Spotify" });
    const [message] = await sync();
    expect(message).toMatchObject({ title: "Spotify", body: "Subscriptions" });
  });

  it("counts several, and says how many need a category", async () => {
    payments.push(
      { id: "t4", amount: -12, date: "2026-12-04", description: "Albert Heijn 1523" },
      { id: "t5", amount: -30, date: "2026-12-04", description: "Qwertz Holding 77" },
    );
    const [message] = await sync();
    expect(message).toMatchObject({
      title: "2 new transactions",
      body: "1 needs a category",
      data: { url: "/review" },
    });
  });

  it("gives a device to whoever signed in on it last, and forgets one that is gone", async () => {
    const other = await signUpTestUser(uniqueTestEmail("push-other"));
    await register({ token: TOKEN, platform: "ios" }, "PUT", other.token);
    payments.push({ id: "t6", amount: -5, date: "2026-12-05", description: "Corner Coffee" });
    expect(await sync()).toHaveLength(0);

    await register({ token: TOKEN, platform: "ios" });
    ticket = { status: "error", details: { error: "DeviceNotRegistered" } };
    payments.push({ id: "t7", amount: -6, date: "2026-12-06", description: "Corner Coffee" });
    expect(await sync()).toHaveLength(1);
    const left = await createDb().select().from(pushToken).where(eq(pushToken.user_id, userId));
    expect(left).toHaveLength(0);
  });

  it("stops when the device is removed", async () => {
    ticket = { status: "ok" };
    await register({ token: TOKEN, platform: "ios" });
    expect((await register({ token: TOKEN }, "DELETE")).status).toBe(200);
    payments.push({ id: "t8", amount: -7, date: "2026-12-07", description: "Corner Coffee" });
    expect(await sync()).toHaveLength(0);
  });
});
