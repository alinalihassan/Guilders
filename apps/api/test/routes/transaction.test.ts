import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  authedFetch,
  createTestUserWithAccount,
  resetTestDb,
  selfFetch,
  uniqueTestEmail,
} from "../helpers";

describe("Transaction routes", () => {
  let token: string;
  let accountId: number;
  let transactionId: number;

  beforeAll(async () => {
    const result = await createTestUserWithAccount({
      email: uniqueTestEmail("transaction"),
      account: { name: "Checking Account" },
    });
    token = result.token;
    accountId = result.accountId;
  });

  afterAll(async () => {
    await resetTestDb();
  });

  it("GET /api/transaction without auth returns 401", async () => {
    const res = await selfFetch("/api/transaction");
    expect(res.status).toBe(401);
  });

  it("GET /api/transaction returns empty for new account", async () => {
    const res = await authedFetch("/api/transaction", token);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(Array.isArray(body)).toBe(true);
    expect(body).toHaveLength(0);
  });

  it("POST /api/transaction creates a transaction and updates account value", async () => {
    const res = await authedFetch("/api/transaction", token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        account_id: accountId,
        amount: "-50.00",
        currency: "EUR",
        timestamp: "2026-03-01T00:00:00.000Z",
        description: "Grocery shopping",
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      id: number;
      amount: string;
      description: string;
      account_id: number;
    };
    expect(parseFloat(body.amount)).toBe(-50);
    expect(body.description).toBe("Grocery shopping");
    expect(body.account_id).toBe(accountId);
    transactionId = body.id;

    const accountRes = await authedFetch(`/api/account/${accountId}`, token);
    if (!accountRes.ok) {
      throw new Error(
        `Failed to get test account: ${accountRes.status} ${await accountRes.text()}`,
      );
    }
    const accountBody = (await accountRes.json()) as { account: { value: string } };
    expect(parseFloat(accountBody.account.value)).toBe(950);
  });

  it("GET /api/transaction lists the created transaction", async () => {
    const res = await authedFetch("/api/transaction", token);
    expect(res.status).toBe(200);

    const body = (await res.json()) as { id: number }[];
    expect(body).toHaveLength(1);
    expect(body[0]!.id).toBe(transactionId);
  });

  it("GET /api/transaction/:id returns the transaction", async () => {
    const res = await authedFetch(`/api/transaction/${transactionId}`, token);
    expect(res.status).toBe(200);

    const body = (await res.json()) as { id: number; description: string };
    expect(body.id).toBe(transactionId);
    expect(body.description).toBe("Grocery shopping");
  });

  it("POST /api/transaction rejects mismatched currency", async () => {
    const res = await authedFetch("/api/transaction", token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        account_id: accountId,
        amount: "-25.00",
        currency: "USD",
        timestamp: "2026-03-01T00:00:00.000Z",
        description: "Wrong currency",
      }),
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("currency");
  });

  it("DELETE /api/transaction/:id deletes and reverts account value", async () => {
    const res = await authedFetch(`/api/transaction/${transactionId}`, token, {
      method: "DELETE",
    });
    expect(res.status).toBe(200);

    const accountRes = await authedFetch(`/api/account/${accountId}`, token);

    if (!accountRes.ok) {
      throw new Error(
        `Failed to get test account: ${accountRes.status} ${await accountRes.text()}`,
      );
    }

    const accountBody = (await accountRes.json()) as { account: { value: string } };
    expect(parseFloat(accountBody.account.value)).toBe(1000);
  });

  it("POST /api/transaction works out the merchant and category of one added by hand", async () => {
    const add = async (fields: Record<string, unknown>) => {
      const res = await authedFetch("/api/transaction", token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account_id: accountId,
          amount: "-9.99",
          currency: "EUR",
          timestamp: "2026-03-02T00:00:00.000Z",
          ...fields,
        }),
      });
      expect(res.status).toBe(200);
      return (await res.json()) as {
        category_id: number | null;
        category_source: string | null;
        merchant_id: number | null;
        reviewed_at: string | null;
      };
    };
    const categories = (await (await authedFetch("/api/category", token)).json()) as {
      id: number;
      name: string;
    }[];
    const named = (name: string) => categories.find((item) => item.name === name)!.id;

    const worked = await add({ description: "Spotify" });
    expect(worked).toMatchObject({
      category_id: named("Subscriptions"),
      category_source: "known",
      reviewed_at: null,
    });
    expect(worked.merchant_id).not.toBeNull();

    // A category someone chose stays theirs.
    expect(await add({ description: "Spotify", category_id: named("Travel") })).toMatchObject({
      category_id: named("Travel"),
      category_source: "user",
    });
  });
});
