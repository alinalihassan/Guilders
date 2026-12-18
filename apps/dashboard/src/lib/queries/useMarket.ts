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
    enabled: q.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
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
