import { getHouseQuarters, houseRegionName, isHouseSymbol } from "./house-prices";
import { normalizeYahooCurrency } from "./yahoo-finance";

/**
 * Prices and names of stocks, funds and coins, from the same public source as the balance history.
 * It needs no key. Only the symbol or the search text is sent.
 */
const YAHOO = "https://query1.finance.yahoo.com";
const HEADERS = { "User-Agent": "Mozilla/5.0", Accept: "application/json" };
const TIMEOUT_MS = 8_000;
const QUOTE_TTL_MS = 5 * 60 * 1000;
const PARALLEL_QUOTES = 4;

export type SymbolType = "stock" | "fund" | "crypto" | "property";

export type MarketSymbol = {
  /** What to ask prices for. For a coin without its currency, such as "BTC". */
  symbol: string;
  name: string;
  exchange: string | null;
  type: SymbolType;
  logo_url: string;
};

export type Quote = {
  symbol: string;
  name: string;
  type: SymbolType;
  price: number;
  currency: string;
  /** Since the previous close, as a fraction. */
  change: number | null;
  logo_url: string;
};

const TYPES: Record<string, SymbolType> = {
  EQUITY: "stock",
  ETF: "fund",
  MUTUALFUND: "fund",
  CRYPTOCURRENCY: "crypto",
};

type SearchResponse = {
  quotes?: {
    symbol?: string;
    shortname?: string;
    longname?: string;
    exchDisp?: string;
    quoteType?: string;
  }[];
};

type ChartResponse = {
  chart?: {
    result?:
      | {
          meta?: {
            symbol?: string;
            currency?: string;
            instrumentType?: string;
            regularMarketPrice?: number;
            chartPreviousClose?: number;
            longName?: string;
            shortName?: string;
          };
        }[]
      | null;
  };
};

async function yahoo<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${YAHOO}${path}`, {
      headers: HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      // An unknown symbol is an answer, not a fault.
      if (response.status !== 404) console.warn("[market] request failed", response.status);
      return null;
    }
    return (await response.json()) as T;
  } catch (error) {
    console.warn("[market] request failed", error instanceof Error ? error.message : error);
    return null;
  }
}

/** "BTC-EUR" is Bitcoin in euros. */
function coinOf(symbol: string): string {
  return symbol.replace(/-[A-Z]{3,4}$/, "");
}

export function symbolLogo(symbol: string, type: SymbolType): string {
  return type === "crypto"
    ? `https://assets.parqet.com/logos/crypto/${encodeURIComponent(coinOf(symbol))}?format=png&size=100`
    : `https://assets.parqet.com/logos/symbol/${encodeURIComponent(symbol)}?format=png&size=100`;
}

/** Finds stocks, funds and coins by name, ticker or ISIN. Null when the source can't be reached. */
export async function searchSymbols(query: string): Promise<MarketSymbol[] | null> {
  const params = new URLSearchParams({ q: query, quotesCount: "12", newsCount: "0" });
  const data = await yahoo<SearchResponse>(`/v1/finance/search?${params}`);
  if (!data) return null;

  const found = new Map<string, MarketSymbol>();
  for (const item of data.quotes ?? []) {
    const type = TYPES[item.quoteType ?? ""];
    if (!type || !item.symbol) continue;
    const symbol = type === "crypto" ? coinOf(item.symbol) : item.symbol;
    if (found.has(symbol)) continue;
    const name = item.longname || item.shortname || symbol;
    found.set(symbol, {
      symbol,
      name: type === "crypto" ? name.replace(/\s+[A-Z]{3}$/, "") : name,
      exchange: type === "crypto" ? null : (item.exchDisp ?? null),
      type,
      logo_url: symbolLogo(symbol, type),
    });
  }
  return [...found.values()];
}

const quotes = new Map<string, { expiresAt: number; quote: Quote }>();

/** Today's price, or null when the symbol is unknown or the source can't be reached. */
export async function getQuote(symbol: string): Promise<Quote | null> {
  const key = symbol.trim().toUpperCase();
  if (isHouseSymbol(key)) return getHouseQuote(key);
  const cached = quotes.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.quote;

  const data = await yahoo<ChartResponse>(
    `/v8/finance/chart/${encodeURIComponent(key)}?range=1d&interval=1d`,
  );
  const meta = data?.chart?.result?.[0]?.meta;
  const type = TYPES[meta?.instrumentType ?? ""];
  if (!meta?.currency || !type || !meta.regularMarketPrice) return null;

  const { currency, scale } = normalizeYahooCurrency(meta.currency);
  const name = meta.longName || meta.shortName || key;
  const quote: Quote = {
    symbol: key,
    name: type === "crypto" ? name.replace(/\s+[A-Z]{3}$/, "") : name,
    type,
    price: meta.regularMarketPrice * scale,
    currency,
    change: meta.chartPreviousClose ? meta.regularMarketPrice / meta.chartPreviousClose - 1 : null,
    logo_url: symbolLogo(key, type),
  };
  quotes.set(key, { expiresAt: Date.now() + QUOTE_TTL_MS, quote });
  return quote;
}

/** The newest index number for homes in a region, which a home's units are counted in. */
async function getHouseQuote(symbol: string): Promise<Quote | null> {
  const latest = (await getHouseQuarters(symbol))?.at(-1);
  return latest
    ? {
        symbol,
        name: `Homes in ${houseRegionName(symbol)}`,
        type: "property",
        price: latest.index,
        currency: "EUR",
        change: null,
        logo_url: "",
      }
    : null;
}

/** A coin has a price per currency: yours when there is one, otherwise dollars. */
export async function getCoinQuote(coin: string, currency: string): Promise<Quote | null> {
  const base = coinOf(coin.trim().toUpperCase());
  return (
    (await getQuote(`${base}-${currency.toUpperCase()}`)) ??
    (currency === "USD" ? null : await getQuote(`${base}-USD`))
  );
}

export async function getQuotes(symbols: string[]): Promise<Map<string, Quote>> {
  const queue = [...new Set(symbols.map((symbol) => symbol.trim().toUpperCase()))];
  const found = new Map<string, Quote>();
  const worker = async () => {
    for (let symbol = queue.shift(); symbol; symbol = queue.shift()) {
      const quote = await getQuote(symbol);
      if (quote) found.set(symbol, quote);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_QUOTES }, worker));
  return found;
}
