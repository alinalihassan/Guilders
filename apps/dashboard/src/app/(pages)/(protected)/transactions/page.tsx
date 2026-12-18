import type { TransactionKind } from "@guilders/api/types";
import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  FileUp,
  ReceiptText,
  Search,
  Sparkles,
  Tag,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { CategoryPicker } from "@/components/common/category-picker";
import { DateRangePicker } from "@/components/common/date-range-picker";
import { EmptyState, ErrorState } from "@/components/common/empty-state";
import { Money } from "@/components/common/money";
import { PageHeader } from "@/components/common/page-header";
import {
  TransactionList,
  TransactionListSkeleton,
} from "@/components/transactions/transaction-list";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useDialog } from "@/hooks/useDialog";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import { useReviewCount } from "@/lib/queries/useInsights";
import { useMerchants } from "@/lib/queries/useMerchants";
import { useBulkUpdateTransactions, useTransactionSearch } from "@/lib/queries/useTransactions";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;

const searchSchema = z.object({
  q: z.string().optional().catch(undefined),
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
  account: z.number().optional().catch(undefined),
  category: z.number().optional().catch(undefined),
  merchant: z.number().optional().catch(undefined),
  type: z.enum(["spending", "income", "transfer", "refund"]).optional().catch(undefined),
  review: z.boolean().optional().catch(undefined),
  page: z.number().int().min(1).optional().catch(undefined),
});
type Filters = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/(pages)/(protected)/transactions/")({
  head: () => ({ meta: [{ title: "Transactions · Guilders" }] }),
  validateSearch: searchSchema,
  component: TransactionsPage,
});

const KIND_LABELS: { value: TransactionKind; label: string; done: string }[] = [
  { value: "transfer", label: "Transfer between my accounts", done: "marked as transfers" },
  { value: "refund", label: "Money back for a purchase", done: "marked as money back" },
  { value: "standard", label: "Ordinary income or spending", done: "marked as ordinary" },
];

function TransactionsPage() {
  const { page = 1, ...filters } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data, isLoading, isPlaceholderData, isError, refetch } = useTransactionSearch(filters, {
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  const { data: reviewCount = 0 } = useReviewCount();
  const { open: openAddTransaction } = useDialog("addTransaction");
  const { open: openImport } = useDialog("import");
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const setFilters = (next: Partial<Filters>) => {
    setSelected(new Set());
    navigate({ search: (current) => ({ ...current, page: undefined, ...next }), replace: true });
  };
  const items = data?.items ?? [];
  const isFiltered = Object.values(filters).some((value) => value != null && value !== "");
  const isEmptyLedger = !isFiltered && data?.total === 0;
  const allSelected = items.length > 0 && items.every((item) => selected.has(item.id));

  return (
    <>
      <PageHeader title="Transactions">
        <Button variant="outline" size="sm" onClick={() => openImport({})}>
          <FileUp />
          Import
        </Button>
        <Button size="sm" className="max-md:hidden" onClick={() => openAddTransaction({})}>
          Add transaction
        </Button>
      </PageHeader>

      {isEmptyLedger ? (
        <EmptyState
          icon={ReceiptText}
          title="No transactions yet"
          description="Import a statement from your bank and Guilders sorts it into categories, or add one by hand."
        >
          <Button onClick={() => openImport({})}>Import a statement</Button>
          <Button variant="outline" onClick={() => openAddTransaction({})}>
            Add one by hand
          </Button>
        </EmptyState>
      ) : (
        <>
          <FilterBar filters={filters} onChange={setFilters} reviewCount={reviewCount} />

          <div className="text-muted-foreground flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 border-b py-3 text-sm">
            <Checkbox
              aria-label="Select everything on this page"
              className="hidden sm:block"
              disabled={!items.length}
              checked={allSelected}
              onCheckedChange={(checked) =>
                setSelected(new Set(checked === true ? items.map((item) => item.id) : []))
              }
            />
            {data && (
              <>
                <span>
                  {data.total.toLocaleString()} {data.total === 1 ? "transaction" : "transactions"}
                </span>
                {data.spending !== 0 && (
                  <span>
                    <Money
                      value={data.spending}
                      currency={data.currency}
                      className="text-foreground font-medium"
                    />{" "}
                    spent
                  </span>
                )}
                {data.income > 0 && (
                  <span>
                    <Money
                      value={data.income}
                      currency={data.currency}
                      className="text-foreground font-medium"
                    />{" "}
                    came in
                  </span>
                )}
              </>
            )}
          </div>

          <div
            className={cn("pt-4 transition-opacity", isPlaceholderData && "opacity-60")}
            aria-busy={isPlaceholderData}
          >
            {isLoading ? (
              <TransactionListSkeleton rows={12} />
            ) : isError ? (
              <ErrorState what="your transactions" onRetry={refetch} />
            ) : items.length === 0 ? (
              filters.review ? (
                <EmptyState
                  icon={Sparkles}
                  title="All sorted"
                  description="Every transaction has a category. New ones that need a look will show up here."
                >
                  <Button variant="outline" onClick={() => setFilters({ review: undefined })}>
                    See all transactions
                  </Button>
                </EmptyState>
              ) : (
                <EmptyState
                  icon={Search}
                  title="Nothing matches"
                  description="Try a longer period or fewer filters."
                >
                  <Button variant="outline" onClick={() => navigate({ search: {} })}>
                    Clear filters
                  </Button>
                </EmptyState>
              )
            ) : (
              <TransactionList
                items={items}
                showAccount={!filters.account}
                selected={selected}
                onSelect={(id, checked) => {
                  const next = new Set(selected);
                  if (checked) next.add(id);
                  else next.delete(id);
                  setSelected(next);
                }}
              />
            )}
          </div>

          {data && data.total > PAGE_SIZE && (
            <nav
              aria-label="Pages"
              className="text-muted-foreground mt-6 flex items-center justify-between border-t pt-4 text-sm"
            >
              <span>
                {((page - 1) * PAGE_SIZE + 1).toLocaleString()}–
                {Math.min(page * PAGE_SIZE, data.total).toLocaleString()} of{" "}
                {data.total.toLocaleString()}
              </span>
              <div className="flex gap-2">
                <PageButton page={page - 1} disabled={page <= 1}>
                  <ChevronLeft /> Newer
                </PageButton>
                <PageButton page={page + 1} disabled={page * PAGE_SIZE >= data.total}>
                  Older <ChevronRight />
                </PageButton>
              </div>
            </nav>
          )}
        </>
      )}

      {selected.size > 0 && (
        <SelectionBar ids={[...selected]} onClear={() => setSelected(new Set())} />
      )}
    </>
  );
}

function PageButton({
  page,
  disabled,
  children,
}: {
  page: number;
  disabled: boolean;
  children: React.ReactNode;
}) {
  const navigate = Route.useNavigate();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={disabled}
      onClick={async (event) => {
        const top = event.currentTarget.closest("main");
        await navigate({
          search: (current) => ({ ...current, page: page > 1 ? page : undefined }),
        });
        top?.scrollIntoView();
      }}
    >
      {children}
    </Button>
  );
}

const ALL = "all";

/** Searches shortly after typing stops, and follows along when the filter is cleared elsewhere. */
function SearchBox({ value, onSearch }: { value: string; onSearch: (text: string) => void }) {
  // Only holds what is being typed. Once focus leaves, the box shows the search in the URL again,
  // so the two can't drift apart.
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const commit = (text: string) => {
    clearTimeout(timer.current);
    if (text.trim() !== value) onSearch(text.trim());
  };

  return (
    <div className="relative w-full sm:w-64">
      <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
      <Input
        type="search"
        value={draft ?? value}
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => onSearch(next.trim()), 250);
        }}
        onBlur={() => {
          if (draft === null) return;
          commit(draft);
          setDraft(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && draft !== null) commit(draft);
        }}
        placeholder="Name, note or amount"
        aria-label="Search transactions"
        className="h-9 pl-9"
      />
    </div>
  );
}

function FilterBar({
  filters,
  onChange,
  reviewCount,
}: {
  filters: Filters;
  onChange: (next: Partial<Filters>) => void;
  reviewCount: number;
}) {
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const { data: merchants } = useMerchants();
  const topLevel = accounts?.filter((account) => account.parent == null) ?? [];
  const category = categories?.find((item) => item.id === filters.category);
  const merchant = merchants?.find((item) => item.id === filters.merchant);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <SearchBox value={filters.q ?? ""} onSearch={(q) => onChange({ q: q || undefined })} />
      <DateRangePicker
        allowAll
        value={{ from: filters.from, to: filters.to }}
        onChange={({ from, to }) => onChange({ from, to })}
      />
      <CategoryPicker
        value={filters.category}
        onSelect={(next) => onChange({ category: next?.id })}
      >
        <Button variant="outline" size="sm" className={cn(category && "border-primary")}>
          <Tag className="text-muted-foreground" />
          {category?.name ?? "Category"}
        </Button>
      </CategoryPicker>
      <Select
        value={filters.type ?? ALL}
        onValueChange={(value) =>
          onChange({ type: value === ALL ? undefined : (value as Filters["type"]) })
        }
      >
        <SelectTrigger
          aria-label="Type"
          className={cn("h-9 w-auto gap-2", filters.type && "border-primary")}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All types</SelectItem>
          <SelectItem value="spending">Spending</SelectItem>
          <SelectItem value="income">Income</SelectItem>
          <SelectItem value="refund">Money back</SelectItem>
          <SelectItem value="transfer">Transfers</SelectItem>
        </SelectContent>
      </Select>
      {topLevel.length > 1 && (
        <Select
          value={filters.account ? String(filters.account) : ALL}
          onValueChange={(value) =>
            onChange({ account: value === ALL ? undefined : Number(value) })
          }
        >
          <SelectTrigger
            aria-label="Account"
            className={cn("h-9 w-auto max-w-44 gap-2", filters.account && "border-primary")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All accounts</SelectItem>
            {topLevel.map((account) => (
              <SelectItem key={account.id} value={String(account.id)}>
                {account.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {merchant && (
        <Button
          variant="outline"
          size="sm"
          className="border-primary"
          aria-label={`Stop filtering by ${merchant.name}`}
          onClick={() => onChange({ merchant: undefined })}
        >
          {merchant.name}
          <X className="text-muted-foreground" />
        </Button>
      )}
      {(reviewCount > 0 || filters.review) && (
        <Button
          variant={filters.review ? "default" : "outline"}
          size="sm"
          aria-pressed={!!filters.review}
          onClick={() => onChange({ review: filters.review ? undefined : true })}
        >
          To review
          <span className="tabular-nums opacity-70">{reviewCount}</span>
        </Button>
      )}
    </div>
  );
}

function SelectionBar({ ids, onClear }: { ids: number[]; onClear: () => void }) {
  const { mutate, isPending } = useBulkUpdateTransactions();
  const count = `${ids.length} ${ids.length === 1 ? "transaction" : "transactions"}`;

  return (
    <div
      role="toolbar"
      aria-label="Change selected transactions"
      className="bg-popover fixed bottom-6 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-xl border p-1.5 pl-4 text-sm shadow-lg"
    >
      <span className="mr-2 font-medium whitespace-nowrap">{ids.length} selected</span>
      <CategoryPicker
        onSelect={(category) =>
          mutate(
            { ids, category_id: category?.id ?? null },
            {
              onSuccess: () => {
                toast(`${count} moved to ${category?.name ?? "no category"}`);
                onClear();
              },
            },
          )
        }
      >
        <Button size="sm" variant="secondary" disabled={isPending}>
          <Tag />
          Set category
        </Button>
      </CategoryPicker>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="secondary" disabled={isPending}>
            <ArrowLeftRight />
            Mark as
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top">
          {KIND_LABELS.map((kind) => (
            <DropdownMenuItem
              key={kind.value}
              onSelect={() =>
                mutate(
                  { ids, kind: kind.value },
                  {
                    onSuccess: () => {
                      toast(`${count} ${kind.done}`);
                      onClear();
                    },
                  },
                )
              }
            >
              {kind.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        size="icon"
        variant="ghost"
        className="size-9"
        onClick={onClear}
        aria-label="Clear selection"
      >
        <X />
      </Button>
    </div>
  );
}
