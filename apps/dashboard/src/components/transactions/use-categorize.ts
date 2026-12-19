import type { Category } from "@guilders/api/types";
import { toast } from "sonner";

import {
  type BulkChange,
  type BulkTarget,
  useBulkUpdateTransactions,
  useRestoreTransactions,
} from "@/lib/queries/useTransactions";
import { draftFromTransaction, textChoices } from "@/lib/rules";
import { useStore } from "@/lib/store";
import { toastWithUndo } from "@/lib/undo";

/** Change transactions, say what happened and offer to undo it. */
export function useChangeTransactions() {
  const { mutateAsync, isPending } = useBulkUpdateTransactions();
  const { mutate: restore, mutateAsync: restoreAsync } = useRestoreTransactions();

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

  /** Files them, with the rest of what was spent at the same shops, and offers to leave that out. */
  const file = (
    target: BulkTarget,
    category: Pick<Category, "id" | "name">,
    describe: (similar: number) => { message: string; description: string },
    onlyThese: { label: string; message: string },
  ) =>
    mutateAsync({ target, change: { category_id: category.id } }).then(
      ({ similar, previous }) => {
        const { message, description } = describe(similar);
        toastWithUndo(message, () => restore(previous), {
          description,
          action: {
            label: onlyThese.label,
            onClick: () =>
              void restoreAsync(previous).then(
                () =>
                  change(
                    target,
                    { category_id: category.id, apply_to_similar: false },
                    () => onlyThese.message,
                  ),
                () => {},
              ),
          },
        });
      },
      () => {},
    );
  return { change, file, isPending };
}

/**
 * Set one transaction's category. The rest of what was spent at that shop goes along, and for
 * anything else a rule can do it.
 */
export function useCategorize() {
  const { change, file } = useChangeTransactions();
  const openDialog = useStore((state) => state.openDialog);

  return (
    transaction: {
      id: number;
      amount: string | number;
      description: string;
      merchant?: { name: string } | null;
    },
    category: Pick<Category, "id" | "name"> | null,
  ) => {
    const target = { ids: [transaction.id] };
    if (!category) {
      change(target, { category_id: null }, () => "Category removed");
      return;
    }
    const { merchant } = transaction;
    // Only spending at a shop is remembered. Income and payments without one need a rule.
    if (!merchant || Number(transaction.amount) > 0) {
      change(target, { category_id: category.id }, () => `Filed under ${category.name}`, {
        description: "A rule can do this for every payment like it.",
        action: {
          label: "Make a rule",
          onClick: () => {
            const payment = { ...transaction, merchantName: merchant?.name };
            openDialog({
              type: "rule",
              draft: draftFromTransaction({ ...payment, categoryId: category.id }),
              from: { id: transaction.id, choices: textChoices(payment) },
            });
          },
        },
      });
      return;
    }
    void file(
      target,
      category,
      (similar) => ({
        message: similar
          ? `${(similar + 1).toLocaleString()} payments at ${merchant.name} moved to ${category.name}`
          : `Filed under ${category.name}`,
        description: similar
          ? "New ones will go here too. What you sorted yourself stayed."
          : `New payments at ${merchant.name} will go here too.`,
      }),
      { label: "Only this one", message: `Only this one is under ${category.name}` },
    );
  };
}
