import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { authedFetch, resetTestDb, signUpTestUser, uniqueTestEmail } from "../helpers";

type Item = { key: string; status: string };

describe("Recurring payments", () => {
  let token: string;

  const send = (path: string, method: string, body: unknown) =>
    authedFetch(path, token, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const list = async () =>
    (await (await authedFetch("/api/insights/recurring", token)).json()) as Item[];
  const answer = (keys: string[], status: string) =>
    send("/api/insights/recurring", "PUT", { keys, status });

  beforeAll(async () => {
    token = (await signUpTestUser(uniqueTestEmail("recurring"))).token;
    const account = (await (
      await send("/api/account", "POST", {
        name: "Daily",
        type: "asset",
        subtype: "depository",
        value: "1000",
        currency: "EUR",
      })
    ).json()) as { id: number };
    const now = new Date();
    const rows = ["Netflix", "Spotify"].flatMap((name, index) =>
      [0, 1, 2, 3, 4].map((back) => ({
        date: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1 - back, 5 + index, 12))
          .toISOString()
          .slice(0, 10),
        description: name,
        amount: index ? -10.99 : -13.99,
      })),
    );
    const res = await send("/api/transaction/import", "POST", {
      account_id: account.id,
      rows,
    });
    expect(res.status, await res.clone().text()).toBe(200);
  });

  afterAll(async () => {
    await resetTestDb();
  });

  it("takes one answer for several, and takes it back", async () => {
    const found = await list();
    expect(found.map((item) => item.status)).toEqual(["detected", "detected"]);
    const keys = found.map((item) => item.key);

    expect((await answer(keys, "confirmed")).status).toBe(200);
    expect((await list()).map((item) => item.status)).toEqual(["confirmed", "confirmed"]);

    expect((await answer([keys[0]!], "dismissed")).status).toBe(200);
    expect((await list()).map((item) => item.key)).toEqual([keys[1]]);

    expect((await answer(keys, "detected")).status).toBe(200);
    expect((await list()).map((item) => item.status)).toEqual(["detected", "detected"]);
  });

  it("needs something to answer", async () => {
    expect((await answer([], "confirmed")).status).toBe(400);
    expect((await answer(["x"], "maybe")).status).toBe(400);
  });
});
