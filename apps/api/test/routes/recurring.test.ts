import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { authedFetch, resetTestDb, signUpTestUser, uniqueTestEmail } from "../helpers";

type Item = {
  key: string;
  status: string;
  plan_id: number | null;
  cadence: string;
  next_date: string;
  last_amount: number;
  history: { transaction_id: number }[];
};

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

  describe("added by the user", () => {
    const post = (body: unknown, as = token) =>
      authedFetch("/api/insights/recurring", as, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const planned = async () => (await list()).filter((item) => item.plan_id != null);

    it("takes one payment, once, and never shows it twice", async () => {
      const before = await list();
      const id = before[0]!.history.at(-1)!.transaction_id;
      const res = await post({ transaction_id: id, cadence: "monthly" });
      expect(res.status, await res.clone().text()).toBe(201);
      const { key } = (await res.json()) as { key: string };

      const after = await list();
      expect(after).toHaveLength(before.length);
      expect(after.find((item) => item.key === key)).toMatchObject({ status: "confirmed" });
      expect(after.find((item) => item.key === key)!.history).toHaveLength(5);

      // Stopping it doesn't bring back the pattern that was detected before.
      await answer([key], "dismissed");
      expect(await list()).toHaveLength(before.length - 1);

      // Saying it again brings back the same one.
      expect(await (await post({ transaction_id: id, cadence: "yearly" })).json()).toEqual({ key });
      expect(await planned()).toMatchObject([{ key, cadence: "yearly" }]);
      await answer([key], "dismissed");
    });

    it("takes one that is still to come, and changes it", async () => {
      const merchant = (await (
        await send("/api/merchant", "POST", { name: "Domain shop" })
      ).json()) as { id: number };
      const next = `${new Date().getUTCFullYear() + 1}-03-03`;
      const coming = {
        merchant_id: merchant.id,
        amount: -12.5,
        currency: "EUR",
        cadence: "yearly",
        date: next,
      };
      expect((await post(coming)).status).toBe(201);
      const [item] = await planned();
      expect(item).toMatchObject({ next_date: next, last_amount: -12.5, history: [] });

      const path = `/api/insights/recurring/${item!.plan_id}`;
      expect((await send(path, "PATCH", { amount: -15 })).status).toBe(200);
      expect(await planned()).toMatchObject([{ last_amount: -15, cadence: "yearly" }]);
      expect((await send(path, "PATCH", {})).status).toBe(400);
      expect((await post({ ...coming, amount: 0 })).status).toBe(400);

      const other = (await signUpTestUser(uniqueTestEmail("recurring-other"))).token;
      expect((await post(coming, other)).status).toBe(404);
      const id = (await list())[0]!.history.at(-1)?.transaction_id ?? 1;
      expect((await post({ transaction_id: id, cadence: "yearly" }, other)).status).toBe(404);
      const changed = await authedFetch(path, other, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: -1 }),
      });
      expect(changed.status).toBe(404);
    });
  });
});
