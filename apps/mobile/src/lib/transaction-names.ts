import type { ListedTransaction } from "@guilders/api/types";

import { formatDay, today, toDay } from "@/lib/date-range";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import { useUser } from "@/lib/queries/useUser";

export function dayHeading(day: string): string {
  if (day === today()) return "Today";
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (day === toDay(yesterday)) return "Yesterday";
  return formatDay(day, { weekday: true });
}

export const dayOf = (item: Pick<ListedTransaction, "timestamp">) =>
  String(item.timestamp).slice(0, 10);

/** Names by id, for the line under a transaction. */
export function useTransactionNames() {
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const { data: user } = useUser();
  return {
    accounts: new Map(accounts?.map((account) => [account.id, account.name])),
    categories: new Map(categories?.map((category) => [category.id, category.name])),
    colors: new Map(categories?.map((category) => [category.id, category.color])),
    timeFormat: user?.timeFormat ?? "24",
  };
}
