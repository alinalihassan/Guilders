import type { Category, ListedTransaction } from "@guilders/api/types";
import { toast } from "sonner";

import { useBulkUpdateTransactions } from "@/lib/queries/useTransactions";

/** Set one transaction's category, then offer the same for the rest from that merchant. */
export function useCategorize() {
  const { mutate } = useBulkUpdateTransactions();

  return (transaction: ListedTransaction, category: Category | null) => {
    mutate(
      { ids: [transaction.id], category_id: category?.id ?? null },
      {
        onSuccess: () => {
          if (!category) {
            toast("Category removed");
            return;
          }
          const { merchant } = transaction;
          toast(`Filed under ${category.name}`, {
            description: merchant
              ? `New payments at ${merchant.name} will go here too.`
              : undefined,
            action: merchant
              ? {
                  label: "Apply to past ones",
                  onClick: () =>
                    mutate(
                      { ids: [transaction.id], category_id: category.id, apply_to_similar: true },
                      {
                        onSuccess: ({ similar }) =>
                          toast(
                            similar === 0
                              ? "No other transactions to change"
                              : `${similar} more from ${merchant.name} moved to ${category.name}`,
                          ),
                      },
                    ),
                }
              : undefined,
          });
        },
      },
    );
  };
}
