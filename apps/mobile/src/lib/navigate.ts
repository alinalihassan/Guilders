import { router } from "expo-router";

import type { TransactionFilters } from "@/lib/queries/useTransactions";

/** Opens the Transactions tab showing only what matches. */
export function showTransactions(filters: TransactionFilters = {}) {
  const params = Object.fromEntries(
    Object.entries(filters)
      .filter(([, value]) => value != null && value !== "" && value !== false)
      .map(([key, value]) => [key, String(value)]),
  );
  router.navigate({ pathname: "/(app)/(transactions)", params: { ...params, at: Date.now() } });
}

export function openAccount(account: { id: number }) {
  router.push({ pathname: "/(app)/(home)/account/[id]", params: { id: account.id } });
}
