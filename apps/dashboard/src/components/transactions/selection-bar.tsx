import type { TransactionKind, TransactionSearchResult } from "@guilders/api/types";
import { ArrowLeftRight, Check, Tag, Trash2, X } from "lucide-react";
import type { ReactNode } from "react";

import { CategoryPicker } from "@/components/common/category-picker";
import { Money } from "@/components/common/money";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { keyLabel } from "@/lib/shortcuts";

import { useChangeTransactions } from "./use-categorize";
import type { TransactionSelection } from "./use-selection";

const KINDS: { value: TransactionKind; label: string; done: string }[] = [
  { value: "transfer", label: "Transfer between my accounts", done: "marked as transfers" },
  { value: "refund", label: "Money back for a purchase", done: "marked as money back" },
  { value: "standard", label: "Ordinary income or spending", done: "marked as ordinary" },
];

export function SelectionBar({
  selection,
  totals,
}: {
  selection: TransactionSelection;
  totals: TransactionSearchResult;
}) {
  const { change, file, isPending } = useChangeTransactions();
  const { target, count, size } = selection;

  return (
    <div
      role="toolbar"
      aria-label="Change selected transactions"
      className="bg-popover animate-in fade-in slide-in-from-bottom-3 fixed bottom-20 left-1/2 z-30 flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-1 rounded-2xl border p-1.5 pl-4 text-sm shadow-[0_8px_30px_rgb(0_0_0/0.14)] duration-200 md:bottom-6"
    >
      <div className="mr-2 grid leading-tight whitespace-nowrap">
        <span className="font-medium tabular-nums">{size.toLocaleString()} selected</span>
        {selection.canSelectEverything ? (
          <button
            type="button"
            onClick={selection.selectAll}
            className="text-primary cursor-pointer text-left text-xs hover:underline"
          >
            Select all {totals.total.toLocaleString()}
          </button>
        ) : (
          <SelectionSum selection={selection} totals={totals} />
        )}
      </div>
      <CategoryPicker
        side="top"
        onSelect={(category) => {
          if (category) {
            void file(
              target,
              category,
              (similar) => ({
                message: `${count} moved to ${category.name}`,
                description: similar
                  ? `So did ${similar.toLocaleString()} more at the same shops, and new ones will.`
                  : "New payments at the same shops will go here too.",
              }),
              { label: "Only these", message: `Only these are under ${category.name}` },
            );
          } else change(target, { category_id: null }, () => `${count} moved to no category`);
          selection.clear();
        }}
      >
        <Button size="sm" variant="ghost" data-bulk-category disabled={isPending}>
          <Tag />
          <span className="max-sm:sr-only">Category</span>
          <Kbd className="max-md:hidden">C</Kbd>
        </Button>
      </CategoryPicker>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="ghost" disabled={isPending}>
            <ArrowLeftRight />
            <span className="max-sm:sr-only">Counts as</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top">
          {KINDS.map((kind) => (
            <DropdownMenuItem
              key={kind.value}
              onSelect={() => {
                change(target, { kind: kind.value }, () => `${count} ${kind.done}`);
                selection.clear();
              }}
            >
              {kind.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <IconAction
        label="Mark as reviewed"
        shortcut="e"
        disabled={isPending}
        onClick={() => {
          change(target, {}, () => `${count} marked as reviewed`);
          selection.clear();
        }}
      >
        <Check />
      </IconAction>
      <IconAction label="Delete" shortcut="⌫" onClick={selection.askToDelete}>
        <Trash2 />
      </IconAction>
      <span className="bg-border mx-1 h-5 w-px" />
      <IconAction label="Clear selection" shortcut="escape" onClick={selection.clear}>
        <X />
      </IconAction>
    </div>
  );
}

function SelectionSum({
  selection,
  totals,
}: {
  selection: TransactionSelection;
  totals: TransactionSearchResult;
}) {
  const chosen = selection.items.filter(
    (item) => item.kind !== "transfer" && selection.ids.has(item.id),
  );
  const currency = selection.everything ? totals.currency : chosen[0]?.currency;
  if (!currency) return <span className="text-muted-foreground text-xs">Transfers only</span>;
  if (!selection.everything && chosen.some((item) => item.currency !== currency)) {
    return <span className="text-muted-foreground text-xs">Several currencies</span>;
  }
  const sum = selection.everything
    ? totals.income - totals.spending
    : chosen.reduce((total, item) => total + Number(item.amount), 0);
  return <Money value={sum} currency={currency} className="text-muted-foreground text-xs" />;
}

function IconAction({
  label,
  shortcut,
  children,
  ...props
}: {
  label: string;
  shortcut: string;
  children: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button size="icon" variant="ghost" className="size-9" aria-label={label} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" className="flex items-center gap-2">
        {label} <Kbd>{keyLabel(shortcut)}</Kbd>
      </TooltipContent>
    </Tooltip>
  );
}
