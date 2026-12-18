import type { Category, ListedTransaction } from "@guilders/api/types";
import { ArrowLeftRight, ChevronDown, CornerDownLeft, StickyNote } from "lucide-react";
import { Fragment } from "react";

import { CategoryColorIcon } from "@/components/common/category-color-icon";
import { CategoryPicker } from "@/components/common/category-picker";
import { MerchantLogo } from "@/components/common/merchant-logo";
import { Money } from "@/components/common/money";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { useDialog } from "@/hooks/useDialog";
import { formatDay, today, toDay } from "@/lib/date-range";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import { cn } from "@/lib/utils";

import { useCategorize } from "./use-categorize";

type TransactionListProps = {
  items: ListedTransaction[];
  /** Leave out where every row is from the same account. */
  showAccount?: boolean;
  selected?: Set<number>;
  onSelect?: (id: number, selected: boolean) => void;
};

export function TransactionList({
  items,
  showAccount = false,
  selected,
  onSelect,
}: TransactionListProps) {
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const accountById = new Map(accounts?.map((account) => [account.id, account]));
  const categoryById = new Map(categories?.map((category) => [category.id, category]));
  let lastDay = "";

  return (
    <div>
      {items.map((item) => {
        const day = String(item.timestamp).slice(0, 10);
        const isNewDay = day !== lastDay;
        lastDay = day;
        return (
          <Fragment key={item.id}>
            {isNewDay && (
              <h3 className="text-muted-foreground pt-5 pb-1.5 text-xs font-medium first:pt-0">
                {dayHeading(day)}
              </h3>
            )}
            <TransactionRow
              item={item}
              category={item.category_id != null ? categoryById.get(item.category_id) : undefined}
              accountName={showAccount ? accountById.get(item.account_id)?.name : undefined}
              selected={selected?.has(item.id)}
              onSelect={onSelect}
            />
          </Fragment>
        );
      })}
    </div>
  );
}

function dayHeading(day: string): string {
  if (day === today()) return "Today";
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (day === toDay(yesterday)) return "Yesterday";
  return formatDay(day, { weekday: true });
}

function TransactionRow({
  item,
  category,
  accountName,
  selected = false,
  onSelect,
}: {
  item: ListedTransaction;
  category?: Category;
  accountName?: string;
  selected?: boolean;
  onSelect?: (id: number, selected: boolean) => void;
}) {
  const { open: openEdit } = useDialog("editTransaction");
  const categorize = useCategorize();
  const details = [
    item.kind === "refund" && "Money back",
    item.counterparty && `${Number(item.amount) < 0 ? "To" : "From"} ${item.counterparty}`,
    accountName,
    ...item.tags.map((tag) => tag.name),
  ].filter(Boolean);

  return (
    <div
      className={cn(
        "group -mx-2 flex items-center gap-3 rounded-lg px-2 transition-colors hover:bg-muted/70",
        selected && "bg-accent hover:bg-accent",
      )}
    >
      {onSelect && (
        <Checkbox
          checked={selected}
          onCheckedChange={(checked) => onSelect(item.id, checked === true)}
          aria-label={`Select ${item.title}`}
          className="hidden sm:block"
        />
      )}
      <button
        type="button"
        onClick={() => openEdit({ transaction: item })}
        className="focus-visible:ring-ring flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md py-2 text-left outline-none focus-visible:ring-2"
      >
        <MerchantLogo
          key={item.merchant?.logo_url}
          name={item.title}
          logoUrl={item.merchant?.logo_url}
          className="size-9 text-sm"
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-medium">{item.title}</span>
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
          onSelect={(next) => categorize(item, next)}
          classification={
            Number(item.amount) > 0 && item.kind === "standard" ? "income" : "expense"
          }
          allowClear
        >
          <button
            type="button"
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
      <span className="flex w-24 shrink-0 items-center justify-end gap-1 text-sm font-medium">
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
}

export function TransactionListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div aria-busy aria-label="Loading transactions">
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
