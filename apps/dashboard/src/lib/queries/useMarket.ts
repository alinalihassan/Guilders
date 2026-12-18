import type { MarketSymbol, Quote } from "@guilders/api/types";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { api, rpcJson } from "../api";

const TYPING_MS = 200;

function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), TYPING_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

/** Stocks, funds and coins by name, ticker or ISIN. */
export function useSymbolSearch(text: string) {
  const q = useSettled(text.trim());
  return useQuery({
    queryKey: ["market", "search", q.toLowerCase()],
    queryFn: async () => rpcJson<MarketSymbol[]>(await api.market.search.$get({ query: { q } })),
    enabled: q.length > 0 && !ADDRESS.test(q),
    placeholderData: keepPreviousData,
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
}

/** Looks like a public address rather than the name of something. */
const ADDRESS = /^(0x[0-9a-f]{40}|bc1[a-z0-9]{11,71}|[1-9A-HJ-NP-Za-km-z]{26,44})$/i;

export type WalletSymbol = MarketSymbol & { units: number };

/** What a public wallet address holds. Off while the text isn't an address. */
export function useWallet(text: string) {
  const address = useSettled(text.trim());
  return useQuery({
    queryKey: ["market", "wallet", address],
    queryFn: async () =>
      rpcJson<WalletSymbol>(await api.market.wallet.$get({ query: { address } })),
    enabled: ADDRESS.test(address),
    staleTime: 60 * 1000,
    retry: false,
  });
}

export function isWalletAddress(text: string): boolean {
  return ADDRESS.test(text.trim());
}

export function useQuote(item: Pick<MarketSymbol, "symbol" | "type"> | null, currency?: string) {
  return useQuery({
    queryKey: ["market", "quote", item?.symbol, currency],
    queryFn: async () =>
      rpcJson<Quote>(
        await api.market.quote.$get({
          query: { symbol: item!.symbol, type: item!.type, currency },
        }),
      ),
    enabled: !!item,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

export type HousePrices = {
  symbol: string;
  region: string;
  index_then: number;
  index_now: number;
  as_of: string;
};

/** Dutch regions a home can follow. */
export function useHouseRegions() {
  return useQuery({
    queryKey: ["market", "house-regions"],
    staleTime: Infinity,
    queryFn: async () =>
      rpcJson<{ symbol: string; name: string }[]>(await api.market["house-prices"].regions.$get()),
  });
}

export async function fetchHousePrices(symbol: string, date?: string): Promise<HousePrices> {
  return rpcJson<HousePrices>(await api.market["house-prices"].$get({ query: { symbol, date } }));
}

/** How prices in a region moved since a day. */
export function useHousePrices(symbol: string, date: string | null) {
  return useQuery({
    queryKey: ["market", "house-prices", symbol, date],
    queryFn: () => fetchHousePrices(symbol, date!),
    enabled: !!date,
    placeholderData: keepPreviousData,
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
}
