import type { ListedTransaction } from "@guilders/api/types";
import { useState } from "react";
import { toast } from "sonner";

import { useDialog } from "@/hooks/useDialog";
import {
  type BulkTarget,
  type TransactionFilters,
  useBulkDeleteTransactions,
} from "@/lib/queries/useTransactions";
import { hasMod, useKeys } from "@/lib/shortcuts";

import { useChangeTransactions } from "./use-categorize";

const rows = () => [...document.querySelectorAll<HTMLElement>("[data-transaction]")];
const idOf = (row: Element | null | undefined) =>
  Number(row?.closest<HTMLElement>("[data-transaction]")?.dataset.transaction) || null;

type Selected = {
  list: string;
  ids: ReadonlySet<number>;
  everything: boolean;
  /** Where a range with Shift starts. */
  anchor: number | null;
};
const nothingIn = (list: string): Selected => ({
  list,
  ids: new Set(),
  everything: false,
  anchor: null,
});

export type TransactionSelection = ReturnType<typeof useTransactionSelection>;

/**
 * Which transactions are selected, and everything the keyboard does in the list. Selecting all
 * takes the loaded rows first and, the second time, every transaction that matches.
 */
export function useTransactionSelection(
  items: ListedTransaction[],
  total: number,
  filters: TransactionFilters,
) {
  // A selection belongs to the list it was made in, however that list changes.
  const list = JSON.stringify(filters);
  const [selected, setSelected] = useState(() => nothingIn(list));
  if (selected.list !== list) setSelected(nothingIn(list));
  const { ids, everything, anchor } = selected;
  const { change } = useChangeTransactions();
  const { mutate: remove } = useBulkDeleteTransactions();
  const { open: confirm } = useDialog("confirmation");

  const size = everything ? total : ids.size;
  const coversLoaded = everything || (items.length > 0 && items.every((item) => ids.has(item.id)));
  const target: BulkTarget = everything ? { filter: filters } : { ids: [...ids] };
  const count = `${size.toLocaleString()} ${size === 1 ? "transaction" : "transactions"}`;

  const clear = () => setSelected(nothingIn(list));
  const select = (next: Iterable<number>, from = anchor) => {
    setSelected({ list, ids: new Set(next), everything: false, anchor: from });
  };
  const selectAll = () => {
    if (coversLoaded && items.length < total) setSelected({ ...selected, everything: true });
    else select(items.map((item) => item.id));
  };
  const range = (from: number, to: number) => {
    const start = items.findIndex((item) => item.id === from);
    const end = items.findIndex((item) => item.id === to);
    if (start < 0 || end < 0) return [to];
    return items.slice(Math.min(start, end), Math.max(start, end) + 1).map((item) => item.id);
  };
  const toggle = (id: number, options: { range: boolean }) => {
    const current = everything ? new Set(items.map((item) => item.id)) : new Set(ids);
    if (options.range && anchor != null) {
      select([...current, ...range(anchor, id)]);
      return;
    }
    if (!current.delete(id)) current.add(id);
    select(current, id);
  };
  const askToDelete = () =>
    confirm({
      title: `Delete ${count}?`,
      description: "The amounts are taken out of the account balances too. This can't be undone.",
      confirmText: "Delete",
      variant: "destructive",
      onConfirm: () =>
        remove(
          { target },
          {
            onSuccess: ({ deleted, skipped }) => {
              clear();
              if (!skipped) return;
              toast(deleted ? `${deleted.toLocaleString()} deleted` : "Nothing was deleted", {
                description: `${skipped.toLocaleString()} came from your bank, which would bring them back. Those stay.`,
              });
            },
          },
        ),
    });

  useKeys((event) => {
    const key = event.key.toLowerCase();
    if (hasMod(event)) {
      if (key !== "a") return false;
      selectAll();
      return true;
    }
    // The row with focus, or else the one under the pointer.
    const focused = document.activeElement?.closest("[data-transaction]");
    const current = focused ?? document.querySelector("[data-transaction]:hover");
    const currentId = idOf(current);

    switch (key) {
      case "arrowdown":
      case "arrowup":
      case "j":
      case "k": {
        const all = rows();
        const index = current ? all.indexOf(current as HTMLElement) : -1;
        const down = key === "arrowdown" || key === "j";
        const next =
          focused || (current && event.shiftKey)
            ? all[index + (down ? 1 : -1)]
            : all[Math.max(index, 0)];
        const nextId = idOf(next);
        if (!next || !nextId) return false;
        next.querySelector<HTMLElement>("[data-row]")?.focus({ preventScroll: true });
        next.scrollIntoView({ block: "nearest" });
        if (event.shiftKey && currentId) {
          const from = anchor ?? currentId;
          select(range(from, nextId), from);
        }
        return true;
      }
      case "x":
        if (!currentId) return false;
        toggle(currentId, { range: event.shiftKey });
        return true;
      case "c": {
        const picker =
          size > 0
            ? document.querySelector<HTMLElement>("[data-bulk-category]")
            : current?.querySelector<HTMLElement>("[data-category]");
        picker?.click();
        return !!picker;
      }
      case "e": {
        const reviewed = size > 0 ? target : currentId ? { ids: [currentId] } : null;
        if (!reviewed) return false;
        change(reviewed, {}, ({ updated }) =>
          updated === 1 ? "Marked as reviewed" : `${updated} marked as reviewed`,
        );
        clear();
        return true;
      }
      case "backspace":
      case "delete":
        if (size === 0) return false;
        askToDelete();
        return true;
      case "escape":
        if (size === 0) return false;
        clear();
        return true;
      case "/":
        document.querySelector<HTMLInputElement>("[data-search]")?.focus();
        return true;
      default:
        return false;
    }
  });

  return {
    ids,
    everything,
    size,
    count,
    target,
    coversLoaded,
    canSelectEverything: coversLoaded && !everything && items.length < total,
    isEmpty: size === 0,
    has: (id: number) => everything || ids.has(id),
    items,
    toggle,
    selectAll,
    clear,
    askToDelete,
  };
}
