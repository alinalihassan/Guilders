import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";

import { account, type InsertAccount } from "../../db/schema/accounts";
import { AccountSubtypeEnum, AccountTypeEnum } from "../../db/schema/enums";
import { institutionConnection } from "../../db/schema/institution-connections";
import { trade } from "../../db/schema/trades";
import { transaction } from "../../db/schema/transactions";
import { applyRulesToTransactions } from "../../lib/apply-rules";
import { seedDefaultCategoriesForUser } from "../../lib/categories";
import { createDb, type Database } from "../../lib/db";
import { enrichUserTransactions } from "../../lib/enrichment/run";
import { SYNCED_ACCOUNT_LOCKED_ATTRIBUTES } from "../../lib/locked-attributes";
import { insertNewTransactions } from "../../lib/persist-transactions";
import { openSecret } from "../../lib/secrets";
import { ProviderError } from "../provider-error";
import {
  FULL_READ,
  getActivity,
  getOrders,
  getPositions,
  getSummary,
  type HistoryQuery,
  type HistoryReach,
  isRejectedKey,
} from "./client";
import { activityRows, instrumentLogo, marketSymbol, tradeRows } from "./map";
import type { Trading212Position, Trading212Summary } from "./types";

const CASH = "cash";
const TRADE_CHUNK = 500;

export type Trading212Portfolio = { summary: Trading212Summary; positions: Trading212Position[] };

export async function fetchPortfolio(credentials: string): Promise<Trading212Portfolio> {
  const [summary, positions] = await Promise.all([
    getSummary(credentials),
    getPositions(credentials),
  ]);
  return { summary, positions };
}

export async function syncTrading212Connection(
  userId: string,
  institutionConnectionId: number,
): Promise<string | null> {
  const db = createDb();
  const connection = await db.query.institutionConnection.findFirst({
    where: { id: institutionConnectionId },
    with: { providerConnection: true, institution: true },
  });
  const secret = connection?.providerConnection?.secret;
  if (!secret) throw new Error("Trading 212 key not found");
  const credentials = await openSecret(secret);

  try {
    const portfolio = await fetchPortfolio(credentials);
    const problem = await saveTrading212(
      db,
      userId,
      institutionConnectionId,
      credentials,
      connection.institution?.logo_url ?? "",
      portfolio,
      FULL_READ,
    );
    if (connection.broken) await setBroken(db, institutionConnectionId, false);
    return problem;
  } catch (error) {
    if (isRejectedKey(error)) await setBroken(db, institutionConnectionId, true);
    throw error;
  }
}

async function setBroken(db: Database, id: number, broken: boolean) {
  await db.update(institutionConnection).set({ broken }).where(eq(institutionConnection.id, id));
}

/** One investment account, with what is in it below. Rows are kept, so notes and links survive. */
export async function saveTrading212(
  db: Database,
  userId: string,
  institutionConnectionId: number,
  credentials: string,
  logoUrl: string,
  { summary, positions }: Trading212Portfolio,
  reach: HistoryReach,
): Promise<string | null> {
  const existing = await db.query.account.findMany({
    where: { institution_connection_id: institutionConnectionId, user_id: userId },
  });
  const byProviderId = new Map(existing.map((item) => [item.provider_account_id, item]));
  const currency = summary.currency.toUpperCase();
  const cash = summary.totalValue - summary.investments.currentValue;
  const common = {
    type: AccountTypeEnum.asset,
    user_id: userId,
    institution_connection_id: institutionConnectionId,
    locked_attributes: SYNCED_ACCOUNT_LOCKED_ATTRIBUTES,
  };

  const save = async (fields: Omit<InsertAccount, keyof typeof common>) => {
    const found = byProviderId.get(fields.provider_account_id!);
    if (found) {
      await db
        .update(account)
        .set({ ...fields, updated_at: new Date() })
        .where(eq(account.id, found.id));
      return found.id;
    }
    const [created] = await db
      .insert(account)
      .values({ ...common, ...fields })
      .returning({ id: account.id });
    return created!.id;
  };

  const parentId = await save({
    provider_account_id: String(summary.id),
    subtype: AccountSubtypeEnum.brokerage,
    name: "Trading 212",
    image: logoUrl,
    value: summary.totalValue.toFixed(4),
    cost: (cash + summary.investments.totalCost).toFixed(4),
    currency,
  });

  const kept = new Set<string>([String(summary.id)]);
  // A cent of rounding isn't worth a row.
  if (Math.abs(cash) >= 0.01) {
    kept.add(CASH);
    await save({
      provider_account_id: CASH,
      parent: parentId,
      subtype: AccountSubtypeEnum.depository,
      name: "Cash",
      value: cash.toFixed(4),
      currency,
    });
  }

  for (const { instrument, quantity, walletImpact } of positions) {
    const id = `position:${instrument.ticker}`;
    kept.add(id);
    const known = byProviderId.get(id);
    await save({
      provider_account_id: id,
      parent: parentId,
      subtype: AccountSubtypeEnum.stock,
      name: instrument.name.slice(0, 100),
      value: walletImpact.currentValue.toFixed(4),
      cost: walletImpact.totalCost.toFixed(4),
      units: String(quantity),
      currency: (walletImpact.currency || currency).toUpperCase(),
      // Looked up until it is found; it doesn't change after that.
      ticker: known?.ticker ?? (await marketSymbol(instrument)),
      image: instrumentLogo(instrument.isin),
    });
  }

  const gone = existing.filter(
    (item) => item.parent === parentId && !kept.has(item.provider_account_id ?? ""),
  );
  if (gone.length) {
    await db.delete(account).where(
      inArray(
        account.id,
        gone.map((item) => item.id),
      ),
    );
  }

  const connection = await db.query.institutionConnection.findFirst({
    where: { id: institutionConnectionId },
    columns: { history_complete: true },
  });
  const history = { readAll: !connection?.history_complete, reach };
  const lists = await Promise.allSettled([
    saveActivity(db, userId, parentId, currency, credentials, history),
    saveOrders(db, parentId, currency, credentials, history),
  ]);
  const isCutShort = lists.some((list) => list.status === "fulfilled" && !list.value);
  if (isCutShort || lists.every((list) => list.status === "fulfilled")) {
    await db
      .update(institutionConnection)
      .set({ history_complete: !isCutShort })
      .where(eq(institutionConnection.id, institutionConnectionId));
  }
  const failed = lists.find((list) => list.status === "rejected");
  if (!failed) return null;
  // The balances are right without it, and the next sync picks it up.
  console.warn("[Trading212 sync] history skipped", failed.reason);
  return failed.reason instanceof ProviderError
    ? `Balances are up to date, but not the history. ${failed.reason.message}`
    : "Balances are up to date, but the history couldn't be read. We'll try again later.";
}

type Reading = Omit<HistoryQuery, "isKnown">;

/** Purchases and sales, each tied to what is left of it. Returns whether that was all of them. */
async function saveOrders(
  db: Database,
  accountId: number,
  currency: string,
  credentials: string,
  reading: Reading,
): Promise<boolean> {
  const saved = await db
    .select({ id: trade.provider_trade_id })
    .from(trade)
    .where(and(eq(trade.account_id, accountId), isNotNull(trade.provider_trade_id)));
  const known = new Set(saved.map((row) => row.id));
  const orders = await getOrders(credentials, { ...reading, isKnown: (id) => known.has(id) });
  const rows = tradeRows(orders.items, accountId, currency);
  for (let i = 0; i < rows.length; i += TRADE_CHUNK) {
    await db
      .insert(trade)
      .values(rows.slice(i, i + TRADE_CHUNK))
      .onConflictDoNothing({ target: [trade.account_id, trade.provider_trade_id] });
  }
  // Something sold and bought again later is a new holding with an old history.
  await db.execute(sql`
    update ${trade} set holding_id = holding.id
    from ${account} holding
    where ${trade.account_id} = ${accountId}
      and holding.parent = ${accountId}
      and holding.provider_account_id = 'position:' || ${trade.symbol}
      and ${trade.holding_id} is distinct from holding.id
  `);
  return orders.isComplete;
}

async function saveActivity(
  db: Database,
  userId: string,
  accountId: number,
  currency: string,
  credentials: string,
  reading: Reading,
): Promise<boolean> {
  const rows = await db
    .select({ id: transaction.provider_transaction_id })
    .from(transaction)
    .where(
      and(eq(transaction.account_id, accountId), isNotNull(transaction.provider_transaction_id)),
    );
  const known = new Set(rows.map((row) => row.id));
  const { activity, isComplete } = await getActivity(credentials, {
    ...reading,
    isKnown: (id) => known.has(id),
  });
  const fresh = activityRows(activity, accountId, currency);
  if (!fresh.length) return isComplete;

  await seedDefaultCategoriesForUser(db, userId);
  const added = await insertNewTransactions(db, accountId, fresh);
  await applyRulesToTransactions(db, userId, added);
  await enrichUserTransactions(db, userId);
  return isComplete;
}
