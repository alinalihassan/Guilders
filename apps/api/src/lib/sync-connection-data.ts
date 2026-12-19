import { and, eq } from "drizzle-orm";

import { account } from "../db/schema/accounts";
import { AccountSubtypeEnum, AccountTypeEnum } from "../db/schema/enums";
import { getProvider } from "../providers";
import { syncEnableBankingConnection } from "../providers/enablebanking/sync";
import { ProviderError } from "../providers/provider-error";
import { getSnapTradeClient } from "../providers/snaptrade/client";
import { syncTrading212Connection } from "../providers/trading212/sync";
import type { ProviderName } from "../providers/types";
import { createDb } from "./db";
import { isProviderPaused, PAUSED_PROVIDER_MESSAGE } from "./features";
import { SYNCED_ACCOUNT_LOCKED_ATTRIBUTES } from "./locked-attributes";
import { persistProviderTransactions } from "./persist-transactions";

const PAYMENTS_MISSING =
  "Balances are up to date, but the payments of some accounts couldn't be read. We'll try again later.";

/**
 * Brings a connection up to date. Gives back a message for the user when only part of it worked.
 * Use `syncConnection` instead, which also writes down how it went.
 */
export async function syncConnectionData(params: {
  providerName: ProviderName;
  userId: string;
  institutionConnectionId: number;
}): Promise<string | null> {
  if (isProviderPaused(params.providerName)) throw new ProviderError(PAUSED_PROVIDER_MESSAGE);
  switch (params.providerName) {
    case "SnapTrade":
      return syncSnapTradeConnection(params.userId, params.institutionConnectionId);
    case "Trading212":
      return syncTrading212Connection(params.userId, params.institutionConnectionId);
    case "EnableBanking":
      return syncEnableBankingConnection(params.userId, params.institutionConnectionId);
    case "Teller":
    case "LunchFlow":
      return syncPullBasedConnection(
        params.providerName,
        params.userId,
        params.institutionConnectionId,
      );
    default:
      throw new Error(`Unknown provider: ${params.providerName}`);
  }
}

/**
 * Sync accounts and transactions for pull-based providers (Teller, LunchFlow).
 * Fetches accounts via the provider, upserts them, then syncs transactions per account.
 */
async function syncPullBasedConnection(
  providerName: ProviderName,
  userId: string,
  institutionConnectionId: number,
): Promise<string | null> {
  const db = createDb();
  const provider = getProvider(providerName);

  const accounts = await provider.getAccounts({
    userId,
    connectionId: institutionConnectionId,
  });

  if (!accounts.length) {
    console.log(`[${providerName} sync] no accounts found`, { userId, institutionConnectionId });
    return null;
  }

  const existingAccounts = await db
    .select({ id: account.id, provider_account_id: account.provider_account_id })
    .from(account)
    .where(eq(account.institution_connection_id, institutionConnectionId));

  const existingByProviderId = new Map(
    existingAccounts
      .filter((a) => a.provider_account_id)
      .map((a) => [a.provider_account_id!, a.id]),
  );

  let problem: string | null = null;
  for (const { balance_unknown, ...providerAcc } of accounts) {
    if (!providerAcc.provider_account_id) continue;

    let currency = providerAcc.currency;
    if (currency === "RUR") currency = "RUB";

    const existingId = existingByProviderId.get(providerAcc.provider_account_id);

    if (existingId) {
      await db
        .update(account)
        .set({
          ...(!balance_unknown && { value: providerAcc.value, currency }),
          updated_at: new Date(),
        })
        .where(eq(account.id, existingId));
    } else {
      const [inserted] = await db
        .insert(account)
        .values({ ...providerAcc, currency, locked_attributes: SYNCED_ACCOUNT_LOCKED_ATTRIBUTES })
        .returning({ id: account.id });
      if (inserted) {
        existingByProviderId.set(providerAcc.provider_account_id, inserted.id);
      }
    }

    const accountId = existingByProviderId.get(providerAcc.provider_account_id);
    if (!accountId) continue;

    try {
      const providerTxns = await provider.getTransactions({
        id: accountId,
        accountId: providerAcc.provider_account_id,
      });
      await persistProviderTransactions(db, userId, accountId, providerTxns);
    } catch (error) {
      console.error(
        `[${providerName} sync] Failed to sync transactions for account:`,
        providerAcc.provider_account_id,
        error,
      );
      problem = PAYMENTS_MISSING;
    }
  }

  console.log(`[${providerName} sync] complete`, {
    userId,
    institutionConnectionId,
    accounts: accounts.length,
  });
  return problem;
}

/**
 * Sync SnapTrade holdings for all accounts under an institution connection.
 * SnapTrade is brokerage-only: it syncs positions + cash, not traditional transactions.
 */
async function syncSnapTradeConnection(
  userId: string,
  institutionConnectionId: number,
): Promise<string | null> {
  const db = createDb();

  const instConn = await db.query.institutionConnection.findFirst({
    where: { id: institutionConnectionId },
    with: {
      providerConnection: true,
      institution: true,
      accounts: true,
    },
  });
  if (!instConn?.providerConnection?.secret) {
    throw new Error("SnapTrade provider connection secret not found");
  }
  if (!instConn.institution) {
    throw new Error("SnapTrade institution not found");
  }

  const client = getSnapTradeClient();
  if (!client) {
    throw new Error("SnapTrade is not configured.");
  }

  const snapTradeAccounts = instConn.accounts.filter((a) => a.provider_account_id && !a.parent);
  if (!snapTradeAccounts.length) {
    console.log("[SnapTrade sync] no accounts to sync", { userId, institutionConnectionId });
    return null;
  }

  let problem: string | null = null;
  for (const existingAccount of snapTradeAccounts) {
    if (!existingAccount.provider_account_id) continue;

    try {
      const response = await client.accountInformation.getUserHoldings({
        userId,
        userSecret: instConn.providerConnection.secret,
        accountId: existingAccount.provider_account_id,
      });

      const snapAccount = response.data?.account;
      if (!snapAccount) continue;

      const totalValue = snapAccount.balance?.total?.amount ?? 0;
      const totalCurrency = snapAccount.balance?.total?.currency?.toUpperCase() ?? "EUR";
      const parentName = snapAccount.institution_name ?? "SnapTrade Account";
      const totalCost =
        response.data?.positions?.reduce(
          (acc, position) => acc + (position.average_purchase_price ?? 0) * (position.units ?? 0),
          0,
        ) ?? totalValue;

      await db
        .update(account)
        .set({
          type: AccountTypeEnum.asset,
          subtype: AccountSubtypeEnum.brokerage,
          user_id: userId,
          name: parentName,
          value: totalValue.toString(),
          currency: totalCurrency,
          cost: totalCost.toString(),
          institution_connection_id: institutionConnectionId,
          provider_account_id: snapAccount.id,
          image: instConn.institution.logo_url,
          locked_attributes: SYNCED_ACCOUNT_LOCKED_ATTRIBUTES,
          parent: null,
          updated_at: new Date(),
        })
        .where(eq(account.id, existingAccount.id));

      await db
        .delete(account)
        .where(and(eq(account.parent, existingAccount.id), eq(account.user_id, userId)));

      const positions = response.data?.positions ?? [];
      const positionsValue = positions.reduce((acc, position) => {
        const units = position.units ?? 0;
        const price = position.price ?? 0;
        return acc + price * units;
      }, 0);
      const cashValue = totalValue - positionsValue;

      await db.insert(account).values({
        type: AccountTypeEnum.asset,
        subtype: AccountSubtypeEnum.depository,
        user_id: userId,
        parent: existingAccount.id,
        name: "Cash",
        value: cashValue.toString(),
        cost: cashValue.toString(),
        units: null,
        currency: totalCurrency,
        ticker: null,
        institution_connection_id: institutionConnectionId,
        image: instConn.institution.logo_url,
        provider_account_id: null,
        locked_attributes: SYNCED_ACCOUNT_LOCKED_ATTRIBUTES,
      });

      for (const position of positions) {
        const units = position.units ?? 0;
        const price = position.price ?? 0;
        const average = position.average_purchase_price ?? 0;
        const symbol = position.symbol?.symbol;

        await db.insert(account).values({
          type: AccountTypeEnum.asset,
          subtype: AccountSubtypeEnum.stock,
          user_id: userId,
          parent: existingAccount.id,
          name: symbol?.description ?? "Stock",
          value: (price * units).toString(),
          cost: (average * units).toString(),
          units: units.toString(),
          currency: symbol?.currency?.code?.toUpperCase() ?? totalCurrency,
          ticker: symbol?.symbol ?? symbol?.raw_symbol ?? null,
          institution_connection_id: institutionConnectionId,
          image: typeof symbol?.logo_url === "string" ? symbol.logo_url : null,
          provider_account_id: null,
          locked_attributes: SYNCED_ACCOUNT_LOCKED_ATTRIBUTES,
        });
      }

      const parentValue = cashValue + positionsValue;
      await db
        .update(account)
        .set({ value: parentValue.toString(), updated_at: new Date() })
        .where(eq(account.id, existingAccount.id));
    } catch (error) {
      console.error(
        "[SnapTrade sync] Failed to sync holdings for account:",
        existingAccount.provider_account_id,
        error,
      );
      problem = "Some of your accounts couldn't be read. We'll try again later.";
    }
  }

  console.log("[SnapTrade sync] complete", { userId, institutionConnectionId });
  return problem;
}
