import { and, eq, max } from "drizzle-orm";

import { account } from "../../db/schema/accounts";
import { accountBalance } from "../../db/schema/balances";
import { institutionConnection } from "../../db/schema/institution-connections";
import { transaction } from "../../db/schema/transactions";
import { createDb, type Database } from "../../lib/db";
import { SYNCED_ACCOUNT_LOCKED_ATTRIBUTES } from "../../lib/locked-attributes";
import { persistProviderTransactions } from "../../lib/persist-transactions";
import { ProviderError } from "../provider-error";
import { signedBalance } from "../signed-balance";
import { EnableBankingClient, EnableBankingError } from "./client";
import { clientFromSecret, NO_APP } from "./credentials";
import { accountKind, accountName, pickBalance, transactionRows } from "./map";

/** Banks sometimes book a payment days after the fact, so each visit looks back a little. */
const OVERLAP_DAYS = 14;
const ENDED = new Set([
  "EXPIRED_SESSION",
  "CLOSED_SESSION",
  "REVOKED_SESSION",
  "SESSION_DOES_NOT_EXIST",
]);
const APPROVE_AGAIN =
  "Your bank wants you to approve access again. Reconnect it under Connections.";

export async function syncEnableBankingConnection(
  userId: string,
  institutionConnectionId: number,
): Promise<string | null> {
  const db = createDb();
  const connection = await db.query.institutionConnection.findFirst({
    where: { id: institutionConnectionId },
    with: { providerConnection: true, institution: true },
  });
  if (!connection?.connection_id || !connection.institution)
    throw new Error("Connection not found");
  const secret = connection.providerConnection?.secret;
  if (!secret) throw new ProviderError(NO_APP);
  const client = await clientFromSecret(secret);

  try {
    const problem = await syncAccounts(db, client, {
      userId,
      institutionConnectionId,
      sessionId: connection.connection_id,
      bank: connection.institution,
    });
    if (connection.broken) {
      await db
        .update(institutionConnection)
        .set({ broken: false })
        .where(eq(institutionConnection.id, institutionConnectionId));
    }
    return problem;
  } catch (error) {
    if (!(error instanceof EnableBankingError && error.code && ENDED.has(error.code))) throw error;
    await db
      .update(institutionConnection)
      .set({ broken: true })
      .where(eq(institutionConnection.id, institutionConnectionId));
    throw new ProviderError(APPROVE_AGAIN, { cause: error });
  }
}

async function syncAccounts(
  db: Database,
  client: EnableBankingClient,
  params: {
    userId: string;
    institutionConnectionId: number;
    sessionId: string;
    bank: { name: string; logo_url: string };
  },
): Promise<string | null> {
  const session = await client.getSession(params.sessionId);
  if (session.status !== "AUTHORIZED") throw new EnableBankingError(401, "EXPIRED_SESSION");

  const existing = await db.query.account.findMany({
    where: { institution_connection_id: params.institutionConnectionId },
  });

  let problem: string | null = null;
  for (const { uid, identification_hash: hash } of session.accounts_data) {
    const [details, balances] = await Promise.all([
      client.getAccountDetails(uid),
      client.getAccountBalances(uid),
    ]);
    const balance = pickBalance(balances);
    const name = accountName(details, params.bank.name);
    const kind = accountKind(details);
    const currency =
      details.currency && details.currency !== "XXX"
        ? details.currency
        : (balance?.balance_amount.currency ?? "EUR");

    // The hash survives approving again, the uid doesn't. Accounts from before that was known are
    // found by uid, or by being the only one left with this name. An account that does have a
    // hash is another one, even when the bank calls both the same.
    const hashes = new Set(session.accounts_data.map((item) => item.identification_hash));
    const unclaimed = existing.filter((item) => !hashes.has(item.provider_account_id ?? ""));
    const alike = unclaimed.filter(
      (item) => isUid(item.provider_account_id) && item.name === name && item.currency === currency,
    );
    const found =
      existing.find((item) => item.provider_account_id === hash) ??
      unclaimed.find((item) => item.provider_account_id === uid) ??
      (alike.length === 1 ? alike[0] : undefined);

    const fields = {
      ...kind,
      provider_account_id: hash,
      name,
      currency,
      image: params.bank.logo_url,
      ...(balance && { value: signedBalance(kind.type, balance.balance_amount.amount) }),
      updated_at: new Date(),
    };
    let accountId = found?.id;
    if (found) {
      await db.update(account).set(fields).where(eq(account.id, found.id));
      found.provider_account_id = hash;
      // Days written down as a debt are wrong for an account that isn't one. The payments still
      // tell what it was worth back then.
      if (found.type !== kind.type) {
        await db
          .delete(accountBalance)
          .where(
            and(eq(accountBalance.account_id, found.id), eq(accountBalance.source, "recorded")),
          );
      }
    } else {
      const [created] = await db
        .insert(account)
        .values({
          value: "0",
          ...fields,
          user_id: params.userId,
          institution_connection_id: params.institutionConnectionId,
          locked_attributes: SYNCED_ACCOUNT_LOCKED_ATTRIBUTES,
        })
        .returning({ id: account.id });
      accountId = created!.id;
    }

    try {
      await syncTransactions(db, client, params.userId, accountId!, uid);
    } catch (error) {
      if (error instanceof EnableBankingError && error.code && ENDED.has(error.code)) throw error;
      // The balance is in, and the next visit picks these up.
      console.warn("[EnableBanking sync] transactions skipped", {
        accountId,
        error: error instanceof Error ? error.message : "unknown",
      });
      problem =
        error instanceof ProviderError
          ? `Balances are up to date, but not all payments. ${error.message}`
          : "Balances are up to date, but not all payments could be read. We'll try again later.";
    }
  }
  return problem;
}

async function syncTransactions(
  db: Database,
  client: EnableBankingClient,
  userId: string,
  accountId: number,
  uid: string,
) {
  const rows = await db
    .select({ id: transaction.provider_transaction_id })
    .from(transaction)
    .where(eq(transaction.account_id, accountId));
  const [newest] = await db
    .select({ at: max(transaction.timestamp) })
    .from(transaction)
    .where(eq(transaction.account_id, accountId));

  const from = newest?.at && new Date(newest.at.getTime() - OVERLAP_DAYS * 24 * 60 * 60 * 1000);
  const items = await client.getAccountTransactions({
    accountId: uid,
    fetchAll: true,
    ...(from ? { from: from.toISOString().slice(0, 10) } : { strategy: "longest" as const }),
  });
  await persistProviderTransactions(
    db,
    userId,
    accountId,
    transactionRows(items, accountId, new Set(rows.map((row) => row.id))),
  );
}

/** What accounts were saved under before the hash was known. */
function isUid(id: string | null): boolean {
  return /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id ?? "");
}
