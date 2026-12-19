import type { InsertTrade } from "../../db/schema/trades";
import type { InsertTransaction } from "../../db/schema/transactions";
import { searchSymbols } from "../../lib/market";
import { dividendId, movementId, orderId } from "./client";
import type {
  Trading212Activity,
  Trading212Instrument,
  Trading212Movement,
  Trading212Order,
} from "./types";

/** Trading 212 marks the exchange with a letter or country; price history wants its own suffix. */
const EXCHANGES: Record<string, string> = {
  l: ".L",
  a: ".AS",
  d: ".DE",
  p: ".PA",
  m: ".MI",
  e: ".MC",
  s: ".SW",
  CA: ".TO",
  BE: ".BR",
  AT: ".VI",
  PT: ".LS",
};

/** "AAPL_US_EQ" is AAPL, "VUSAl_EQ" is VUSA.L. Null for an exchange we don't know. */
export function symbolFromTicker(ticker: string): string | null {
  const american = ticker.match(/^(.+)_US_EQ$/);
  if (american) return american[1]!.replace("_", "-");
  const other = ticker.match(/^([A-Z0-9]+)(?:([a-z])|_([A-Z]{2}))_EQ$/);
  const suffix = other && EXCHANGES[other[2] ?? other[3]!];
  return suffix ? other[1] + suffix : null;
}

/**
 * The symbol prices are known by. American tickers keep their old name after a company renames
 * itself (Meta is still FB), so those are looked up by ISIN.
 */
export async function marketSymbol(instrument: Trading212Instrument): Promise<string | null> {
  const guess = symbolFromTicker(instrument.ticker);
  const isAmerican = instrument.ticker.endsWith("_US_EQ");
  if ((guess && !isAmerican) || !instrument.isin) return guess;
  const found = await searchSymbols(instrument.isin);
  const match = isAmerican ? found?.find((item) => !item.symbol.includes(".")) : found?.[0];
  return match?.symbol ?? guess;
}

export function instrumentLogo(isin: string | undefined): string | null {
  return isin
    ? `https://assets.parqet.com/logos/isin/${encodeURIComponent(isin)}?format=png&size=100`
    : null;
}

const MOVEMENTS: Record<Trading212Movement["type"], string> = {
  DEPOSIT: "Deposit to Trading 212",
  WITHDRAW: "Withdrawal from Trading 212",
  TRANSFER: "Transfer within Trading 212",
  FEE: "Broker fee",
  INTEREST_ON_FREE_CASH: "Interest on cash",
  LENDING_INTEREST: "Interest on lent shares",
};

function signedAmount({ type, amount }: Trading212Movement): number {
  if (type === "WITHDRAW" || type === "FEE") return -Math.abs(amount);
  return type === "DEPOSIT" ? Math.abs(amount) : amount;
}

export function activityRows(
  activity: Trading212Activity,
  accountId: number,
  currency: string,
): InsertTransaction[] {
  return [
    ...activity.dividends.map((item) => ({
      account_id: accountId,
      amount: item.amount.toFixed(4),
      currency: item.currency || currency,
      timestamp: new Date(item.paidOn),
      description: `Dividend from ${item.instrument?.name ?? item.ticker.split("_")[0]}`,
      provider_transaction_id: dividendId(item),
      image: instrumentLogo(item.instrument?.isin),
    })),
    ...activity.movements.map((item) => ({
      account_id: accountId,
      amount: signedAmount(item).toFixed(4),
      currency: item.currency || currency,
      timestamp: new Date(item.dateTime),
      description: MOVEMENTS[item.type] ?? "Trading 212",
      provider_transaction_id: movementId(item),
    })),
  ];
}

/** Leaves out splits and the like: no money changes hands, and prices already account for them. */
export function tradeRows(
  orders: Trading212Order[],
  accountId: number,
  currency: string,
): InsertTrade[] {
  return orders.flatMap((item) => {
    const { order, fill } = item;
    const impact = fill?.walletImpact;
    const units = Math.abs(fill?.quantity ?? 0);
    if (!fill || !impact || !units || (fill.type !== "TRADE" && !impact.netValue)) return [];
    const isSale = order.side === "SELL";
    const tradeCurrency = (impact.currency || currency).toUpperCase();
    const fees = (impact.taxes ?? []).filter((tax) => tax.currency === impact.currency);
    return {
      account_id: accountId,
      symbol: order.ticker.slice(0, 60),
      name: (order.instrument?.name ?? order.ticker.split("_")[0]!).slice(0, 100),
      image: instrumentLogo(order.instrument?.isin),
      traded_at: new Date(fill.filledAt),
      units: (isSale ? -units : units).toFixed(8),
      amount: Math.abs(impact.netValue).toFixed(4),
      fee: fees.reduce((sum, tax) => sum + Math.abs(tax.quantity), 0).toFixed(4),
      realized_gain: isSale ? (impact.realisedProfitLoss?.toFixed(4) ?? null) : null,
      currency: tradeCurrency,
      provider_trade_id: orderId(item),
    };
  });
}
