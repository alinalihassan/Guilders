import type { QueryClient } from "@tanstack/react-query";

const MONEY_KEYS = new Set([
  "transactions",
  "insights",
  "accounts",
  "balance-history",
  "net-worth-history",
  "merchants",
  "valuations",
  "trades",
  "performance",
]);

/** Refresh everything that is worked out from transactions and balances. */
export function invalidateMoney(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: (query) => MONEY_KEYS.has(String(query.queryKey[0])),
  });
}
