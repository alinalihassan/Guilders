import { generateKeyPairSync } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { handleEnableBankingCallback } from "../../src/callbacks/enablebanking";
import { accountBalance } from "../../src/db/schema/balances";
import { country } from "../../src/db/schema/countries";
import { currency } from "../../src/db/schema/currencies";
import { merchant } from "../../src/db/schema/merchants";
import { provider } from "../../src/db/schema/providers";
import { transaction } from "../../src/db/schema/transactions";
import { createDb } from "../../src/lib/db";
import { enrichUserTransactions } from "../../src/lib/enrichment/run";
import { syncConnectionData } from "../../src/lib/sync-connection-data";
import { enableBankingRedirectUrl } from "../../src/providers/enablebanking/credentials";
import { authedFetch, resetTestDb, signUpTestUser, uniqueTestEmail } from "../helpers";

const { privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

const app = { environment: "PRODUCTION", active: true, redirect_urls: [] as string[] };
let session = "session-1";
let uid = "uid-1";
let expired = false;
let shared = true;
let details: object = { cash_account_type: "CACC" };
let authorizeState = "";
const bank = (name: string, code: string, extra = {}) => ({
  name,
  country: code,
  logo: "https://example.com/bank.png",
  psu_types: ["personal"],
  maximum_consent_validity: 7_776_000,
  beta: false,
  ...extra,
});
const coffee = {
  status: "BOOK",
  credit_debit_indicator: "DBIT",
  transaction_amount: { currency: "EUR", amount: "3.20" },
  booking_date: "2026-12-02",
  creditor: { name: "Corner Coffee" },
  remittance_information: ["Card payment"],
};
let transactions: object[] = [
  coffee,
  // A second, identical coffee on the same day is real.
  coffee,
  { ...coffee, status: "PDNG", booking_date: "2026-12-03" },
  {
    ...coffee,
    credit_debit_indicator: "CRDT",
    transaction_amount: { currency: "EUR", amount: "20.00" },
    entry_reference: "ref-1",
    transaction_id: "changes-every-time",
    debtor: { name: "A Friend" },
    remittance_information: [],
  },
];
const asked: URL[] = [];

const realFetch = globalThis.fetch;
const api = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname !== "api.enablebanking.com") return realFetch(input, init);
  asked.push(url);
  const path = url.pathname;
  if (path === "/application") return Response.json(app);
  if (path === "/aspsps") {
    return Response.json({
      aspsps: [
        bank("Test Bank", "NL"),
        bank("Business Bank", "NL", { psu_types: ["business"] }),
        bank("Far Away Bank", "ZZ"),
      ],
    });
  }
  if (path === "/auth") {
    authorizeState = (JSON.parse(String(init!.body)) as { state: string }).state;
    return Response.json({ url: "https://bank.example/approve" });
  }
  if (path === "/sessions") {
    return Response.json({ session_id: session, accounts: shared ? [{ uid }] : [] });
  }
  if (path.startsWith("/sessions/")) {
    return expired
      ? Response.json({ error: "EXPIRED_SESSION" }, { status: 401 })
      : Response.json({
          status: "AUTHORIZED",
          accounts: [uid],
          accounts_data: [{ uid, identification_hash: "stable-hash" }],
        });
  }
  if (path === `/accounts/${uid}/details`) {
    return Response.json({
      name: "J Doe",
      currency: "EUR",
      account_id: { iban: "NL00BANK0123456789" },
      ...details,
    });
  }
  if (path === `/accounts/${uid}/balances`) {
    const amount = (value: string) => ({ currency: "EUR", amount: value });
    return Response.json({
      balances: [
        { balance_type: "XPCD", balance_amount: amount("999") },
        { balance_type: "ITBD", balance_amount: amount("120.50") },
      ],
    });
  }
  if (path === `/accounts/${uid}/transactions`) return Response.json({ transactions });
  return Response.json({ error: "UNAUTHORIZED_ACCESS" }, { status: 401 });
});

describe("Enable Banking with your own app", () => {
  let token: string;
  let userId: string;
  const queued: unknown[] = [];
  const env = { WEBHOOK_QUEUE: { send: async (event: unknown) => queued.push(event) } };

  const post = (path: string, body: unknown) =>
    authedFetch(`/api/connections${path}`, token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const addKey = async (key = privateKey) => {
    const res = await post("/api-key", { provider_id: "2", api_key: "my-app-id", api_secret: key });
    return { status: res.status, error: ((await res.json()) as { error?: string }).error };
  };
  const approve = async () => {
    const db = createDb();
    const record = await db.query.institution.findFirst({ where: { name: "Test Bank" } });
    const res = await post("", { provider_id: "2", institution_id: String(record!.id) });
    expect(await res.json()).toMatchObject({ redirectURI: "https://bank.example/approve" });
    const url = new URL("http://localhost/callback/providers/enablebanking");
    url.searchParams.set("code", "ok");
    url.searchParams.set("state", authorizeState);
    const back = await handleEnableBankingCallback(new Request(url), env as unknown as Env, url);
    return new URL(back.headers.get("location")!).searchParams.get("bank");
  };
  const connection = () => createDb().query.institutionConnection.findFirst();
  const sync = async () =>
    syncConnectionData({
      providerName: "EnableBanking",
      userId,
      institutionConnectionId: (await connection())!.id,
    });
  const accounts = () =>
    createDb().query.account.findMany({
      where: { user_id: userId },
      with: { transactions: true },
    });

  beforeAll(async () => {
    await resetTestDb();
    ({ token, userId } = await signUpTestUser(uniqueTestEmail("eb")));
    const db = createDb();
    await db.insert(currency).values({ code: "EUR", name: "Euro" }).onConflictDoNothing();
    await db
      .insert(country)
      .values({ code: "NL", name: "Netherlands", currency_code: "EUR" })
      .onConflictDoNothing();
    await db
      .insert(provider)
      .values({ id: 2, name: "EnableBanking", logo_url: "https://example.com/eb.png" })
      .onConflictDoNothing();
    vi.stubGlobal("fetch", api);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("says what is wrong with a key before saving it", async () => {
    expect((await addKey("not really a key")).error).toContain(".pem file");
    expect((await addKey()).error).toContain(enableBankingRedirectUrl());
    app.redirect_urls = [enableBankingRedirectUrl()!];
    app.active = false;
    expect((await addKey()).error).toContain("isn't active yet");
    app.active = true;
    app.environment = "SANDBOX";
    expect((await addKey()).error).toContain("Sandbox");
    app.environment = "PRODUCTION";
    expect(await createDb().query.providerConnection.findMany()).toHaveLength(0);
  });

  it("keeps the key encrypted and lists the banks it can reach", async () => {
    expect((await addKey()).status).toBe(200);
    const db = createDb();
    expect((await db.query.providerConnection.findFirst())!.secret).not.toContain("PRIVATE");
    const banks = await db.query.institution.findMany();
    expect(banks.map((item) => item.name)).toEqual(["Test Bank"]);
  });

  it("explains an approval that shared nothing", async () => {
    shared = false;
    expect(await approve()).toBe("no-accounts");
    expect(await connection()).toBeUndefined();
    shared = true;
  });

  it("refuses an approval nobody asked for", async () => {
    const url = new URL("http://localhost/callback/providers/enablebanking?code=ok&state=made.up");
    const back = await handleEnableBankingCallback(new Request(url), env as unknown as Env, url);
    expect(back.headers.get("location")).toContain("bank=failed");
  });

  it("brings in the account and what was booked", async () => {
    expect(await approve()).toBe("connected");
    expect(queued).toHaveLength(1);
    await sync();
    const [found, ...rest] = await accounts();
    expect(rest).toHaveLength(0);
    expect(found).toMatchObject({ name: "Test Bank 6789", value: "120.5000" });
    expect(found!.transactions.map((item) => item.description).toSorted()).toEqual([
      "A Friend",
      "Corner Coffee, Card payment",
      "Corner Coffee, Card payment",
    ]);
    expect(asked.at(-1)!.searchParams.get("strategy")).toBe("longest");
  });

  it("keeps one account when access is approved again", async () => {
    expired = true;
    await expect(sync()).rejects.toThrow("approve access again");
    expect((await connection())!.broken).toBe(true);

    expired = false;
    session = "session-2";
    uid = "uid-2";
    transactions = [...transactions, { ...coffee, booking_date: "2026-12-05" }];
    expect(await approve()).toBe("connected");
    expect((await connection())!.broken).toBe(false);
    await sync();
    await sync();
    const found = await accounts();
    expect(found).toHaveLength(1);
    expect(found[0]!.transactions).toHaveLength(4);
    expect(asked.at(-1)!.searchParams.get("date_from")).toBe("2026-11-21");
  });

  it("tells a credit card from a current account the bank calls a card", async () => {
    const current = { type: "asset", subtype: "depository", value: "120.5000" };
    const card = { type: "liability", subtype: "creditcard", value: "-120.5000" };
    const db = createDb();
    const synced = async (next: object) => {
      details = next;
      await sync();
      return (await accounts())[0]!;
    };

    const limit = { currency: "EUR", amount: "1000" };
    const { id, ...saved } = await synced({ cash_account_type: "CARD", credit_limit: limit });
    expect(saved).toMatchObject(card);

    // A day written down as a debt goes when the account turns out not to be one.
    await db.insert(accountBalance).values({ account_id: id, date: "2026-12-01", value: "-120.5" });
    expect(await synced({ cash_account_type: "CARD", credit_limit: null })).toMatchObject(current);
    expect(await db.$count(accountBalance, eq(accountBalance.account_id, id))).toBe(0);

    expect(await synced({ cash_account_type: "CARD", account_id: {} })).toMatchObject(card);
    expect(await synced({ cash_account_type: "CACC" })).toMatchObject(current);
  });

  it("never makes a merchant of a friend who pays you back", async () => {
    const line = 'iDEAL bunq.me "DINNER" NL00BANK0123456789 J Doe';
    const payback = {
      ...coffee,
      credit_debit_indicator: "CRDT",
      booking_date: "2026-12-06",
      entry_reference: "payback",
      remittance_information: [line],
    };
    const before = transactions;
    transactions = [...before, payback];
    await sync();
    // The second time nothing is new, and nothing may change.
    await sync();
    transactions = before;
    const found = (await accounts())[0]!.transactions.find((item) => item.description === line);
    expect(found).toMatchObject({ kind: "refund", merchant_id: null });
    const merchants = await createDb().query.merchant.findMany({ where: { user_id: userId } });
    expect(merchants.filter((item) => /dinner/i.test(item.name))).toEqual([]);
  });

  it("repairs a merchant that was the whole text of the bank", async () => {
    const line =
      "Congratulations, you won back 1% of your € 12,50 payment at Corner Shop, simply by using your bunq Card!";
    const db = createDb();
    const owned = async () =>
      (await db.query.merchant.findMany({ where: { user_id: userId } })).map((item) => item.name);
    const before = transactions;
    transactions = [
      ...before,
      {
        ...coffee,
        credit_debit_indicator: "CRDT",
        booking_date: "2026-12-07",
        entry_reference: "cashback",
        remittance_information: [line],
      },
    ];
    await sync();
    expect(await owned()).toContain("Corner Shop");
    expect(await owned()).not.toContain(line);

    const [copied] = await db.insert(merchant).values({ user_id: userId, name: line }).returning();
    const row = (await accounts())[0]!.transactions.find((item) => item.description === line)!;
    await db.update(transaction).set({ merchant_id: copied!.id }).where(eq(transaction.id, row.id));
    transactions = before;
    await enrichUserTransactions(db, userId);
    expect(await enrichUserTransactions(db, userId)).toMatchObject({ updated: 0 });
    expect(await owned()).not.toContain(line);
    const repaired = (await accounts())[0]!.transactions.find((item) => item.id === row.id)!;
    expect(repaired).toMatchObject({ kind: "refund" });
    expect(repaired.merchant_id).not.toBe(copied!.id);
  });

  it("disconnects one bank and nothing else", async () => {
    const id = (await connection())!.id;
    const other = await signUpTestUser(uniqueTestEmail("other"));
    const remove = (as: string) =>
      authedFetch(`/api/connections/institution/${id}`, as, { method: "DELETE" });
    expect((await remove(other.token)).status).toBe(404);
    expect((await remove(token)).status).toBe(200);
    expect(asked.at(-1)!.pathname).toBe("/sessions/session-2");
    expect(await accounts()).toHaveLength(0);
    expect(await createDb().query.providerConnection.findMany()).toHaveLength(1);
  });

  it("finds banks by country", async () => {
    const list = async (query: string) =>
      (await (await authedFetch(`/api/institution${query}`, token)).json()) as unknown[];
    expect(await list("")).toHaveLength(1);
    expect(await list("?country=NL&provider_id=2")).toHaveLength(1);
    expect(await list("?country=DE")).toHaveLength(0);
  });
});
