import type { Category, ListedTransaction } from "@guilders/api/types";
import { ArrowLeftRight, ChevronDown, CornerDownLeft, StickyNote } from "lucide-react";
import { memo, useCallback, useEffect, useRef } from "react";

import { CategoryColorIcon } from "@/components/common/category-color-icon";
import { CategoryPicker } from "@/components/common/category-picker";
import { Money } from "@/components/common/money";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDay, today, toDay } from "@/lib/date-range";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import { hasMod } from "@/lib/shortcuts";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

import { TransactionLogo } from "./transaction-logo";
import { useCategorize } from "./use-categorize";
import { useHold } from "./use-hold";

type TransactionListProps = {
  items: ListedTransaction[];
  /** Leave out where every row is from the same account. */
  showAccount?: boolean;
  /** More rows follow, so the last day may not be complete. */
  hasMore?: boolean;
  selection?: {
    has: (id: number) => boolean;
    isEmpty: boolean;
    toggle: (id: number, options: { range: boolean }) => void;
  };
};

type Toggle = NonNullable<TransactionListProps["selection"]>["toggle"];

type DayGroup = { day: string; items: ListedTransaction[] };

function groupByDay(items: ListedTransaction[]): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const item of items) {
    const day = String(item.timestamp).slice(0, 10);
    const last = groups.at(-1);
    if (last?.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }
  return groups;
}

/** What the day came to. Nothing for a single payment, where it would only repeat the amount. */
function dayTotal(items: ListedTransaction[]): { value: number; currency: string } | null {
  const counted = items.filter((item) => item.kind !== "transfer");
  const currency = counted[0]?.currency;
  if (counted.length < 2 || counted.some((item) => item.currency !== currency)) return null;
  return {
    value: counted.reduce((sum, item) => sum + Number(item.amount), 0),
    currency: currency!,
  };
}

export function TransactionList({
  items,
  showAccount = false,
  hasMore = false,
  selection,
}: TransactionListProps) {
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const accountById = new Map(accounts?.map((account) => [account.id, account]));
  const categoryById = new Map(categories?.map((category) => [category.id, category]));
  const groups = groupByDay(items);
  const categorize = useLatest(useCategorize());
  const toggle = useLatest<Parameters<Toggle>>(selection?.toggle ?? (() => {}));
  // Inside a panel, the panel's own title comes first.
  const Heading = selection ? "h2" : "h3";

  return (
    <div className="grid grid-cols-1 gap-3">
      {groups.map((group, index) => {
        const total = hasMore && index === groups.length - 1 ? null : dayTotal(group.items);
        return (
          <section
            key={group.day}
            className={cn("-mx-2", selection && "md:-ml-8")}
            // Days far off screen aren't laid out, which keeps a long list quick.
            style={
              selection && {
                contentVisibility: "auto",
                containIntrinsicSize: `auto ${32 + group.items.length * 52}px`,
              }
            }
          >
            <Heading
              className={cn(
                "text-muted-foreground flex items-center justify-between px-2 py-1.5 text-xs font-medium",
                selection && "bg-background/95 sticky top-14 z-10 backdrop-blur md:pl-8",
              )}
            >
              {dayHeading(group.day)}
              {total && (
                <Money value={total.value} currency={total.currency} className="font-normal" />
              )}
            </Heading>
            {group.items.map((item) => (
              <TransactionRow
                key={item.id}
                item={item}
                siblings={items}
                category={item.category_id != null ? categoryById.get(item.category_id) : undefined}
                accountName={showAccount ? accountById.get(item.account_id)?.name : undefined}
                otherAccount={
                  item.other_account_id != null
                    ? accountById.get(item.other_account_id)?.name
                    : undefined
                }
                canSelect={!!selection}
                selected={selection?.has(item.id) ?? false}
                isSelecting={!!selection && !selection.isEmpty}
                onToggle={toggle}
                onCategorize={categorize}
              />
            ))}
          </section>
        );
      })}
    </div>
  );
}

/** The same function on every render that always does what the latest one does. */
function useLatest<Args extends unknown[]>(callback: (...args: Args) => void) {
  const latest = useRef(callback);
  useEffect(() => {
    latest.current = callback;
  });
  return useCallback((...args: Args) => latest.current(...args), []);
}

function dayHeading(day: string): string {
  if (day === today()) return "Today";
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (day === toDay(yesterday)) return "Yesterday";
  return formatDay(day, { weekday: true });
}

/** Only drawn again when something about this row changes: there can be hundreds. */
const TransactionRow = memo(function TransactionRow({
  item,
  siblings,
  category,
  accountName,
  otherAccount,
  canSelect,
  selected,
  isSelecting,
  onToggle,
  onCategorize,
}: {
  item: ListedTransaction;
  siblings: ListedTransaction[];
  category?: Category;
  accountName?: string;
  /** Where a transfer came from or went. */
  otherAccount?: string;
  canSelect: boolean;
  selected: boolean;
  /** Whether any row is selected. */
  isSelecting: boolean;
  onToggle: Toggle;
  onCategorize: (item: ListedTransaction, category: Category | null) => void;
}) {
  const openDialog = useStore((state) => state.openDialog);
  const hold = useHold(() => {
    if (canSelect) onToggle(item.id, { range: false });
  });
  const isOut = Number(item.amount) < 0;
  // Says more than the bank, which calls it "Savings transfer 12".
  const title = otherAccount ? `${isOut ? "To" : "From"} ${otherAccount}` : item.title;
  const details = [
    item.kind === "refund" && "Money back",
    item.counterparty && `${isOut ? "To" : "From"} ${item.counterparty}`,
    accountName,
    ...item.tags.map((tag) => tag.name),
  ].filter(Boolean);

  return (
    <div
      data-transaction={item.id}
      data-selected={selected || undefined}
      onMouseDown={(event) => {
        // Holding shift would otherwise select the text in between.
        if (canSelect && event.shiftKey) event.preventDefault();
      }}
      className={cn(
        "group hover:bg-muted/70 relative flex items-center gap-3 rounded-lg px-2 transition-colors duration-100",
        "ring-ring ring-inset has-[[data-row]:focus-visible]:ring-2",
        canSelect && "md:pl-8",
        selected &&
          "bg-primary/[0.07] hover:bg-primary/10 has-[+[data-selected]]:rounded-b-none [[data-selected]+&]:rounded-t-none",
      )}
    >
      {canSelect && (
        <Checkbox
          checked={selected}
          onClick={(event) => {
            event.preventDefault();
            onToggle(item.id, { range: event.shiftKey });
          }}
          tabIndex={-1}
          aria-label={`Select ${title}`}
          className={cn(
            "group-hover:opacity-100 focus-visible:opacity-100 group-focus-within:opacity-100 md:absolute md:left-1.5",
            isSelecting ? "opacity-100" : "hidden opacity-0 md:block",
          )}
        />
      )}
      <button
        type="button"
        data-row
        {...hold.handlers}
        onClick={(event) => {
          if (hold.wasHeld()) return;
          if (isSelecting && hold.isTouch()) {
            onToggle(item.id, { range: false });
          } else if (canSelect && (event.shiftKey || hasMod(event))) {
            onToggle(item.id, { range: event.shiftKey });
          } else openDialog({ type: "editTransaction", transaction: item, siblings });
        }}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 text-left outline-none select-none [-webkit-touch-callout:none]"
      >
        <TransactionLogo
          item={{ ...item, logoUrl: item.merchant?.logo_url }}
          className="size-9 text-sm"
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-medium">{title}</span>
            {item.notes && (
              <StickyNote
                className="text-muted-foreground size-3 shrink-0"
                aria-label="Has a note"
              />
            )}
          </span>
          {details.length > 0 && (
            <span className="text-muted-foreground block truncate text-xs">
              {details.join(" · ")}
            </span>
          )}
        </span>
      </button>
      {item.kind === "transfer" ? (
        <span className="text-muted-foreground hidden w-44 items-center gap-2 px-2 text-sm sm:flex">
          <ArrowLeftRight className="mx-1 size-4" />
          Transfer
        </span>
      ) : (
        <CategoryPicker
          value={item.category_id}
          onSelect={(next) => onCategorize(item, next)}
          classification={
            Number(item.amount) > 0 && item.kind === "standard" ? "income" : "expense"
          }
          allowClear
        >
          <button
            type="button"
            data-category
            aria-label={`Category: ${category?.name ?? "none"}. Change it.`}
            className="hover:bg-background focus-visible:ring-ring flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-md px-1 text-sm outline-none focus-visible:ring-2 sm:w-44 sm:px-2"
          >
            {category ? (
              <CategoryColorIcon category={category} />
            ) : (
              <span className="border-muted-foreground/50 size-6 rounded-full border border-dashed" />
            )}
            <span className={cn("hidden truncate sm:block", !category && "text-muted-foreground")}>
              {category?.name ?? "Add category"}
            </span>
            <ChevronDown className="text-muted-foreground ml-auto hidden size-3.5 opacity-0 group-hover:opacity-100 sm:block" />
          </button>
        </CategoryPicker>
      )}
      <span
        className={cn(
          "flex shrink-0 items-center justify-end gap-1 text-sm font-medium",
          // Without a category button there is nothing to line up with on a phone.
          item.kind === "transfer" ? "sm:w-24" : "w-24",
        )}
      >
        {item.kind === "refund" && <CornerDownLeft className="text-positive size-3" aria-hidden />}
        <Money
          value={item.amount}
          currency={item.currency}
          signed={item.kind !== "transfer"}
          className={item.kind === "transfer" ? "text-muted-foreground" : undefined}
        />
      </span>
    </div>
  );
});

export function TransactionListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div role="status" aria-busy aria-label="Loading transactions">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-2">
          <Skeleton className="size-9 rounded-full" />
          <Skeleton className="h-4 w-40" />
          <Skeleton className="ml-auto hidden h-4 w-28 sm:block" />
          <Skeleton className="ml-4 h-4 w-16" />
        </div>
      ))}
    </div>
  );
}
