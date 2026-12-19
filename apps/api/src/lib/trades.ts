import { and, eq, gte, inArray, or, sql } from "drizzle-orm";

import { type Account, account } from "../db/schema/accounts";
import { accountBalance } from "../db/schema/balances";
import { AccountSubtypeEnum } from "../db/schema/enums";
import { type Trade, trade } from "../db/schema/trades";
import { getAccount } from "./accounts";
import { recordBalances } from "./balances";
import { latestDay, utcDateKey } from "./calendar-dates";
import type { Database } from "./db";
import { pricedValue, refreshParentValue } from "./holdings";
import { ServiceError } from "./service-error";
import { walletAddress } from "./wallets";

/** Purchases and sales the user fills in, from the API or an assistant, go through here. */

export type NewTrade = {
  side: "buy" | "sell";
  units: string;
  /** Paid or received in total, costs included. */
  amount: string;
  fee?: string;
  traded_at: Date;
};

const DECIMALS = 8;

function canTrade(holding: Account): boolean {
  return (
    holding.institution_connection_id == null &&
    !!holding.ticker?.trim() &&
    walletAddress(holding.provider_account_id) == null &&
    (holding.subtype === AccountSubtypeEnum.stock || holding.subtype === AccountSubtypeEnum.crypto)
  );
}

/** Everything bought and sold in an account, or of one holding. Newest first. */
export async function listTrades(
  db: Database,
  userId: string,
  accountId: number,
): Promise<Trade[]> {
  await getAccount(db, userId, accountId);
  return db
    .select()
    .from(trade)
    .where(or(eq(trade.account_id, accountId), eq(trade.holding_id, accountId)))
    .orderBy(sql`${trade.traded_at} desc, ${trade.id} desc`);
}

/** Saves a purchase or a sale, and changes how much there is and what was paid for it. */
export async function createTrade(
  db: Database,
  userId: string,
  holdingId: number,
  { side, units, amount, fee = "0", traded_at: tradedAt }: NewTrade,
): Promise<Trade> {
  if (!canTrade(await getAccount(db, userId, holdingId))) {
    throw new ServiceError(400, "Trades can only be added to a holding you keep yourself");
  }
  if (utcDateKey(tradedAt) > latestDay()) throw new ServiceError(400, "That day is still to come");
  if (Number(fee) > Number(amount)) {
    throw new ServiceError(400, "The costs can't be more than the total");
  }

  const saved = await db.transaction(async (tx) => {
    const holding = await lockHolding(tx, holdingId);
    const owned = Number(holding.units ?? 0);
    const count = Number(units);
    let gain: number | null = null;
    let cost = holding.cost == null ? null : Number(holding.cost);
    if (side === "sell") {
      if (count > owned + 10 ** -DECIMALS) {
        throw new ServiceError(400, `You can't sell more than you have (${owned})`);
      }
      if (cost != null) {
        const paid = cost * Math.min(1, count / owned);
        gain = Number(amount) - paid;
        cost -= paid;
      }
    } else if (cost != null || owned === 0) {
      // Without a purchase price for the rest, the total would look like it was nearly free.
      cost = (cost ?? 0) + Number(amount);
    }
    const signed = side === "sell" ? `-${units}` : units;
    await setHolding(tx, holding, signed, cost);
    const [row] = await tx
      .insert(trade)
      .values({
        account_id: holding.parent ?? holding.id,
        holding_id: holding.id,
        symbol: holding.ticker!.trim().toUpperCase().slice(0, 60),
        name: holding.name,
        image: holding.image,
        traded_at: tradedAt,
        units: signed,
        amount,
        fee,
        realized_gain: gain?.toFixed(4) ?? null,
        currency: holding.currency,
      })
      .returning();
    await forgetDaysSince(tx, holding, tradedAt);
    return row!;
  });
  await revalue(db, userId, holdingId);
  return saved;
}

/** Takes a trade back as if it never happened. */
export async function deleteTrade(db: Database, userId: string, tradeId: number): Promise<void> {
  const found = await db.query.trade.findFirst({ where: { id: tradeId } });
  if (!found) throw new ServiceError(404, "Trade not found");
  const owner = await db.query.account.findFirst({
    where: { id: found.account_id, user_id: userId },
  });
  if (!owner) throw new ServiceError(404, "Trade not found");
  if (found.provider_trade_id) {
    throw new ServiceError(409, "This trade comes from a connection, so it can't be removed");
  }

  const holdingId = found.holding_id;
  await db.transaction(async (tx) => {
    // The holding first, like when adding one, so the two can't wait for each other.
    const holding = holdingId == null ? null : await lockHolding(tx, holdingId);
    const [removed] = await tx.delete(trade).where(eq(trade.id, tradeId)).returning();
    if (!removed) throw new ServiceError(404, "Trade not found");
    if (!holding) return;
    const units = Number(removed.units);
    if (Number(holding.units ?? 0) - units < -(10 ** -DECIMALS)) {
      throw new ServiceError(400, "Some of these were sold later. Remove that sale first");
    }
    let cost = holding.cost == null ? null : Number(holding.cost);
    if (cost != null) {
      cost +=
        units > 0
          ? -Number(removed.amount)
          : Number(removed.amount) - Number(removed.realized_gain ?? 0);
    }
    await setHolding(tx, holding, (-units).toFixed(DECIMALS), cost);
    await forgetDaysSince(tx, holding, removed.traded_at);
  });
  if (holdingId != null) await revalue(db, userId, holdingId);
}

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function lockHolding(tx: Transaction, id: number): Promise<Account> {
  const [holding] = await tx.select().from(account).where(eq(account.id, id)).for("update");
  if (!holding) throw new ServiceError(404, "Holding not found");
  return holding;
}

/** The old price holds until the new one is looked up, which shouldn't keep a row locked. */
async function setHolding(tx: Transaction, holding: Account, units: string, cost: number | null) {
  const owned = Number(holding.units ?? 0);
  const left = Math.max(0, owned + Number(units));
  await tx
    .update(account)
    .set({
      units: sql`greatest(0, coalesce(${account.units}, 0) + ${units}::numeric)`,
      cost: cost == null ? null : Math.max(0, cost).toFixed(4),
      value: owned > 0 ? ((Number(holding.value) / owned) * left).toFixed(4) : holding.value,
      updated_at: new Date(),
    })
    .where(eq(account.id, holding.id));
}

/** What was written down from the day of the trade on no longer holds. */
async function forgetDaysSince(tx: Transaction, holding: Account, date: Date): Promise<void> {
  const ids = holding.parent == null ? [holding.id] : [holding.id, holding.parent];
  await tx
    .delete(accountBalance)
    .where(
      and(
        inArray(accountBalance.account_id, ids),
        eq(accountBalance.source, "recorded"),
        gte(accountBalance.date, utcDateKey(date)),
      ),
    );
}

async function revalue(db: Database, userId: string, holdingId: number): Promise<void> {
  const holding = await getAccount(db, userId, holdingId);
  const value = await pricedValue(db, holding);
  if (value != null) {
    await db
      .update(account)
      .set({ value, updated_at: new Date() })
      .where(and(eq(account.id, holdingId), eq(account.units, holding.units!)));
  }
  await refreshParentValue(db, userId, holding.parent);
  for (const id of [holdingId, holding.parent]) {
    if (id != null) await recordBalances(db, { accountId: id });
  }
}
