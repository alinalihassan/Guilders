import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { account } from "../../src/db/schema/accounts";
import { institutionConnection } from "../../src/db/schema/institution-connections";
import { institution } from "../../src/db/schema/institutions";
import { merchant } from "../../src/db/schema/merchants";
import { providerConnection } from "../../src/db/schema/provider-connections";
import { provider } from "../../src/db/schema/providers";
import { transaction } from "../../src/db/schema/transactions";
import { recordBalances } from "../../src/lib/balances";
import { addUtcDays, todayUtcDate } from "../../src/lib/calendar-dates";
import { createDb } from "../../src/lib/db";
import { enrichUserTransactions } from "../../src/lib/enrichment/run";
import { SYNCED_TRANSACTION_LOCKED_ATTRIBUTES } from "../../src/lib/locked-attributes";
import { authedFetch, createTestUserWithAccount, resetTestDb, uniqueTestEmail } from "../helpers";

type Row = { id: number; value: string; kind: string; category_id: number | null };

describe("Balances, valuations and transfers", () => {
  let token: string;
  let userId: string;
  let checking: number;
  const db = createDb();
  const today = todayUtcDate();

  const send = (path: string, method: string, body?: unknown) =>
    authedFetch(path, token, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const create = async (fields: object) => {
    const res = await send("/api/account", "POST", {
      type: "asset",
      subtype: "depository",
      currency: "EUR",
      value: "1000",
      ...fields,
    });
    expect(res.status).toBe(200);
    return ((await res.json()) as Row).id;
  };
  const pay = async (accountId: number, amount: string, day = today, description = "Lunch") => {
    const res = await send("/api/transaction", "POST", {
      account_id: accountId,
      amount,
      currency: "EUR",
      timestamp: `${day}T12:00:00.000Z`,
      description,
    });
    expect(res.status).toBe(200);
    return ((await res.json()) as Row).id;
  };
  const value = async (id: number) =>
    Number((await db.query.account.findFirst({ where: { id } }))!.value);
  const history = async (id: number, from: string, to = today) => {
    const res = await send(`/api/account/${id}/balance-history?from=${from}&to=${to}`, "GET");
    const body = (await res.json()) as { snapshots: { balance: string }[] };
    return body.snapshots.map((point) => Number(point.balance));
  };
  const row = (id: number) => db.query.transaction.findFirst({ where: { id } });

  beforeAll(async () => {
    ({
      token,
      userId,
      accountId: checking,
    } = await createTestUserWithAccount({
      email: uniqueTestEmail("money"),
      account: { name: "Checking", value: "1000" },
    }));
  });
  afterAll(resetTestDb);

  it("counts a payment once, however often it is deleted or changed", async () => {
    const id = await pay(checking, "-40");
    const results = await Promise.all(
      [1, 2, 3].map(() => send(`/api/transaction/${id}`, "DELETE")),
    );
    expect(results.map((res) => res.status).toSorted()).toEqual([200, 404, 404]);
    expect(await value(checking)).toBe(1000);

    const other = await pay(checking, "-10");
    await Promise.all(
      ["-20", "-30", "-50"].map((amount) => send(`/api/transaction/${other}`, "PUT", { amount })),
    );
    expect(await value(checking)).toBe(1000 + Number((await row(other))!.amount));
    await send(`/api/transaction/${other}`, "DELETE");
    expect(await value(checking)).toBe(1000);
  });

  it("puts a payment from the past in the days already written down", async () => {
    const id = await create({ name: "Savings", value: "500" });
    await recordBalances(db, { accountId: id });
    await pay(id, "-100", addUtcDays(today, -2));
    expect(await history(id, addUtcDays(today, -3))).toEqual([500, 400, 400, 400]);
  });

  it("remembers what a house was worth", async () => {
    const house = await create({ name: "House", subtype: "property", value: "450000" });
    const first = await (await send(`/api/account/${house}/valuation`, "GET")).json();
    expect(first).toEqual([expect.objectContaining({ date: today })]);
    const save = (date: string, amount: string) =>
      send(`/api/account/${house}/valuation`, "PUT", { date, value: amount });
    expect((await save(addUtcDays(today, -4), "400000")).status).toBe(200);
    expect(await history(house, addUtcDays(today, -5))).toEqual([
      400_000, 400_000, 400_000, 400_000, 400_000, 450_000,
    ]);
    expect((await save(today, "460000")).status).toBe(200);
    expect(await value(house)).toBe(460_000);
    expect((await save(addUtcDays(today, 2), "1")).status).toBe(400);

    const list = (await (await send(`/api/account/${house}/valuation`, "GET")).json()) as {
      date: string;
      value: string;
    }[];
    expect(list.map((item) => Number(item.value))).toEqual([460_000, 400_000]);
    // Written down by itself each hour, which leaves what the user said alone.
    await recordBalances(db);
    const remove = () => send(`/api/account/${house}/valuation/${addUtcDays(today, -4)}`, "DELETE");
    expect((await remove()).status).toBe(200);
    expect((await remove()).status).toBe(404);
    const wrong = await send(`/api/account/${checking}/valuation`, "PUT", {
      date: today,
      value: "1",
    });
    expect(wrong.status).toBe(400);
  });

  it("puts every bank card check-in under one merchant", async () => {
    const codes = ["NLOVA1B2C3D4E5F6G7", "NLOVH8J9K1L2M3N4P5"];
    const id = await create({ name: "Trips" });
    for (const code of codes) {
      const trip = await pay(id, "-3.20", today, `${code} www.ovpay.nl, NL`);
      const [made] = await db
        .insert(merchant)
        .values({ user_id: userId, name: code })
        .returning({ id: merchant.id });
      await db.update(transaction).set({ merchant_id: made!.id }).where(eq(transaction.id, trip));
    }
    await enrichUserTransactions(db, userId);
    const names = (await db.select().from(merchant).where(eq(merchant.user_id, userId))).map(
      (item) => item.name,
    );
    expect(names).toContain("OVpay");
    expect(names.filter((name) => codes.includes(name))).toEqual([]);
  });

  it("links both sides of a transfer, and lets go when one is deleted", async () => {
    const savings = await create({ name: "Piggy bank" });
    const out = await pay(checking, "-250", today, "To savings");
    const back = await pay(savings, "250", today, "From checking");
    await enrichUserTransactions(db, userId);
    expect(await db.query.transfer.findMany()).toEqual([
      expect.objectContaining({ outflow_id: out, inflow_id: back }),
    ]);
    expect((await row(back))!.kind).toBe("transfer");
    const listed = (await (
      await authedFetch("/api/transaction/search?type=transfer", token)
    ).json()) as { items: { id: number; other_account_id: number | null }[] };
    expect(listed.items.find((item) => item.id === out)?.other_account_id).toBe(savings);
    expect(listed.items.find((item) => item.id === back)?.other_account_id).toBe(checking);
    await enrichUserTransactions(db, userId);
    expect(await db.query.transfer.findMany()).toHaveLength(1);

    await send(`/api/transaction/${out}`, "DELETE");
    expect(await db.query.transfer.findMany()).toHaveLength(0);
    expect((await row(back))!.kind).toBe("standard");
  });

  it("leaves what comes from a bank to the bank", async () => {
    await db
      .insert(provider)
      .values({ id: 4, name: "LunchFlow", logo_url: "https://example.com/logo.png" })
      .onConflictDoNothing();
    const [bank] = await db
      .insert(institution)
      .values({
        name: "A Bank",
        logo_url: "https://example.com/logo.png",
        provider_id: 4,
        provider_institution_id: "bank",
        enabled: true,
      })
      .returning();
    const [key] = await db
      .insert(providerConnection)
      .values({ user_id: userId, provider_id: 4, secret: "x" })
      .returning();
    const [link] = await db
      .insert(institutionConnection)
      .values({ institution_id: bank!.id, provider_connection_id: key!.id, connection_id: "a" })
      .returning();
    const synced = await create({ name: "Bank", value: "300" });
    await db
      .update(account)
      .set({ institution_connection_id: link!.id })
      .where(eq(account.id, synced));
    const fields = {
      account_id: synced,
      amount: "-5",
      currency: "EUR",
      timestamp: new Date(),
      description: "Coffee",
      provider_transaction_id: "bank-1",
      locked_attributes: SYNCED_TRANSACTION_LOCKED_ATTRIBUTES,
    };
    const [coffee] = await db.insert(transaction).values(fields).returning();
    await expect(db.insert(transaction).values(fields)).rejects.toThrow();

    expect((await send(`/api/transaction/${coffee!.id}`, "DELETE")).status).toBe(409);
    expect((await send(`/api/account/${synced}`, "DELETE")).status).toBe(409);
    expect(await value(synced)).toBe(300);
    // One you add yourself doesn't change what the bank says either.
    await pay(synced, "-20");
    expect(await value(synced)).toBe(300);
  });

  it("doesn't show the database when something is wrong", async () => {
    const res = await send("/api/account/99999999999999999999", "GET");
    expect(res.status).toBe(400);
    const missing = await send("/api/transaction", "POST", {
      account_id: checking,
      amount: "-1",
      currency: "XXX",
      timestamp: new Date().toISOString(),
      description: "x",
      category_id: 2_147_483_647,
    });
    expect(missing.status).toBeGreaterThanOrEqual(400);
    expect(await missing.text()).not.toMatch(/insert into|select |query/i);
  });
});
