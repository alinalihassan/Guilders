import type { Category } from "@guilders/api/types";
import { toast } from "sonner";

import {
  type BulkChange,
  type BulkTarget,
  useBulkUpdateTransactions,
  useRestoreTransactions,
} from "@/lib/queries/useTransactions";
import { toastWithUndo } from "@/lib/undo";

/** Change transactions, say what happened and offer to undo it. */
export function useChangeTransactions() {
  const { mutateAsync, isPending } = useBulkUpdateTransactions();
  const { mutate: restore } = useRestoreTransactions();

  const change = (
    target: BulkTarget,
    values: BulkChange,
    describe: (result: { updated: number; similar: number }) => string,
    options?: Parameters<typeof toastWithUndo>[2],
  ) =>
    // Not a callback of the mutation: those are dropped once the toolbar or row has gone.
    mutateAsync({ target, change: values }).then(
      (result) =>
        result.previous.length
          ? toastWithUndo(describe(result), () => restore(result.previous), options)
          : toast(describe(result)),
      () => {}, // The mutation has already said what went wrong.
    );
  return { change, isPending };
}

/** Set one transaction's category, then offer the same for the rest from that merchant. */
export function useCategorize() {
  const { change } = useChangeTransactions();

  return (
    transaction: { id: number; merchant?: { name: string } | null },
    category: Pick<Category, "id" | "name"> | null,
  ) => {
    const target = { ids: [transaction.id] };
    if (!category) {
      change(target, { category_id: null }, () => "Category removed");
      return;
    }
    const { merchant } = transaction;
    change(target, { category_id: category.id }, () => `Filed under ${category.name}`, {
      description: merchant ? `New payments at ${merchant.name} will go here too.` : undefined,
      action: merchant
        ? {
            label: "Apply to past ones",
            onClick: () =>
              change(target, { category_id: category.id, apply_to_similar: true }, ({ similar }) =>
                similar === 0
                  ? "No other transactions to change"
                  : `${similar} more from ${merchant.name} moved to ${category.name}`,
              ),
          }
        : undefined,
    });
  };
}
