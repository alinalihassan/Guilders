import { createFileRoute } from "@tanstack/react-router";
import {
  ChevronDown,
  Download,
  FileUp,
  Plus,
  ReceiptText,
  Search,
  Sparkles,
  Tag,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { CategoryPicker } from "@/components/common/category-picker";
import { DateRangePicker } from "@/components/common/date-range-picker";
import { EmptyState, ErrorState } from "@/components/common/empty-state";
import { Money } from "@/components/common/money";
import { PageHeader } from "@/components/common/page-header";
import { MonthStrip } from "@/components/transactions/month-strip";
import { SelectionBar } from "@/components/transactions/selection-bar";
import {
  TransactionList,
  TransactionListSkeleton,
} from "@/components/transactions/transaction-list";
import { useTransactionSelection } from "@/components/transactions/use-selection";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TextSkeleton } from "@/components/ui/skeleton";
import { useDialog } from "@/hooks/useDialog";
import { toastApiError } from "@/lib/api";
import { saveFile, toCsv } from "@/lib/csv-export";
import { today } from "@/lib/date-range";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import { useReviewCount } from "@/lib/queries/useInsights";
import { useMerchants } from "@/lib/queries/useMerchants";
import {
  feedOptions,
  fetchAllTransactions,
  NO_CATEGORY,
  useTransactionFeed,
} from "@/lib/queries/useTransactions";
import { boolean, day, number, oneOf, searchParams, text as string } from "@/lib/search-params";
import { cn } from "@/lib/utils";

const readSearch = searchParams({
  q: string,
  from: day,
  to: day,
  account: number,
  category: number,
  merchant: number,
  type: oneOf("spending", "income", "transfer", "refund"),
  review: boolean,
});
type Filters = ReturnType<typeof readSearch>;

export const Route = createFileRoute("/(pages)/(protected)/transactions/")({
  head: () => ({ meta: [{ title: "Transactions · Guilders" }] }),
  validateSearch: readSearch,
  loader: ({ context, location, cause }) => {
    // Typing in the filters is up to the page itself.
    if (typeof document === "undefined" || cause === "stay") return;
    const filters = readSearch(location.search);
    void context.queryClient.prefetchInfiniteQuery(feedOptions(filters));
  },
  component: TransactionsPage,
});

function TransactionsPage() {
  const filters = Route.useSearch();
  // Finding none of these is good news, as long as nothing else narrows the list.
  const looksForUnsorted =
    filters.review ||
    (filters.category === NO_CATEGORY &&
      Object.entries(filters).every(([name, value]) => name === "category" || value == null));
  const navigate = Route.useNavigate();
  const {
    data: feed,
    isLoading,
    isPlaceholderData,
    isError,
    refetch,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useTransactionFeed(filters);
  const { data: reviewCount = 0 } = useReviewCount();
  const { open: openAddTransaction } = useDialog("addTransaction");
  const { open: openImport } = useDialog("import");
  const data = feed?.pages[0];
  const items = feed?.pages.flatMap((page) => page.items) ?? [];
  const selection = useTransactionSelection(items, data?.total ?? 0, filters);

  const setFilters = (next: Partial<Filters>) => {
    navigate({ search: (current) => ({ ...current, ...next }), replace: true });
  };
  const isFiltered = Object.values(filters).some((value) => value != null && value !== "");
  const isEmptyLedger = !isFiltered && data?.total === 0;

  return (
    <>
      <PageHeader title="Transactions">
        <Button variant="outline" size="sm" onClick={() => openImport({})}>
          <FileUp />
          Import
        </Button>
        <Button size="sm" className="max-md:hidden" onClick={() => openAddTransaction({})}>
          <Plus />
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
          <FilterBar
            filters={filters}
            onChange={setFilters}
            onClear={() => navigate({ search: {}, replace: true })}
            reviewCount={reviewCount}
          />

          {(filters.category != null || filters.merchant != null) && (
            <MonthStrip filters={filters} onSelect={setFilters} />
          )}

          <div className="text-muted-foreground flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 border-b py-3 text-sm">
            <Checkbox
              aria-label="Select all"
              className="max-md:hidden"
              disabled={!items.length}
              checked={
                selection.size === 0 ? false : selection.coversLoaded ? true : "indeterminate"
              }
              onCheckedChange={() =>
                selection.coversLoaded ? selection.clear() : selection.selectAll()
              }
            />
            {isLoading && (
              <>
                <TextSkeleton>1,000 transactions</TextSkeleton>
                <TextSkeleton>€10,000.00 spent</TextSkeleton>
                <TextSkeleton>€10,000.00 came in</TextSkeleton>
              </>
            )}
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
                {data.total > 0 && <DownloadButton filters={filters} />}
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
              looksForUnsorted ? (
                <EmptyState
                  icon={Sparkles}
                  title="All sorted"
                  description="Every transaction has a category. New ones that need a look will show up here."
                >
                  <Button
                    variant="outline"
                    onClick={() => setFilters({ review: undefined, category: undefined })}
                  >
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
              <>
                <TransactionList
                  items={items}
                  showAccount={!filters.account}
                  hasMore={hasNextPage}
                  selection={selection}
                />
                {hasNextPage && (
                  <LoadMore
                    key={items.length}
                    loading={isFetchingNextPage}
                    onVisible={() => void fetchNextPage()}
                  />
                )}
              </>
            )}
          </div>
        </>
      )}

      {selection.size > 0 && data && <SelectionBar selection={selection} totals={data} />}
    </>
  );
}

/** Saves what the filters show as a spreadsheet. */
function DownloadButton({ filters }: { filters: Filters }) {
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const [isBusy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      const transactions = await fetchAllTransactions(filters);
      saveFile(
        `guilders-transactions-${today()}.csv`,
        toCsv(transactions, {
          account: (id) => accounts?.find((item) => item.id === id)?.name,
          category: (id) => categories?.find((item) => item.id === id)?.name,
        }),
      );
    } catch (error) {
      toastApiError("Couldn't download your transactions", error);
    }
    setBusy(false);
  };

  return (
    <Button
      variant="ghost"
      size="sm"
      className="text-muted-foreground -my-1.5 -mr-3 ml-auto h-8"
      aria-label="Download these transactions as CSV"
      disabled={!accounts || !categories}
      pending={isBusy}
      onClick={() => void download()}
    >
      <Download />
      <span className="max-sm:hidden">{isBusy ? "Downloading" : "Download"}</span>
    </Button>
  );
}

/** Fetches the next rows a little before the end of the list comes into view. */
function LoadMore({ loading, onVisible }: { loading: boolean; onVisible: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const load = useRef(onVisible);
  useEffect(() => {
    load.current = onVisible;
  });
  useEffect(() => {
    // Looks again after every load, also one that was cut short by a change.
    if (loading || !ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => entry?.isIntersecting && load.current(),
      { rootMargin: "900px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [loading]);
  return (
    <div ref={ref} className="min-h-24 pt-3" aria-busy={loading}>
      <TransactionListSkeleton rows={3} />
    </div>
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
        data-search
        className="h-9 pl-9"
      />
    </div>
  );
}

function FilterBar({
  filters,
  onChange,
  onClear,
  reviewCount,
}: {
  filters: Filters;
  onChange: (next: Partial<Filters>) => void;
  onClear: () => void;
  reviewCount: number;
}) {
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const { data: merchants } = useMerchants();
  const active = Object.values({ ...filters, to: undefined }).filter(
    (value) => value != null && value !== "" && value !== false,
  ).length;
  // The ones worth choosing from, and the one chosen if that is inside another account.
  const choices =
    accounts?.filter((account) => account.parent == null || account.id === filters.account) ?? [];
  const isGone = !!accounts && !choices.some((account) => account.id === filters.account);
  const category = categories?.find((item) => item.id === filters.category);
  const merchant = merchants?.find((item) => item.id === filters.merchant);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <SearchBox value={filters.q ?? ""} onSearch={(q) => onChange({ q: q || undefined })} />
      {/* One row to swipe through on a phone, part of the same row everywhere else. */}
      <div className="flex gap-2 max-sm:-mx-4 max-sm:w-[calc(100%+2rem)] max-sm:[scrollbar-width:none] max-sm:overflow-x-auto max-sm:px-4 max-sm:py-0.5 sm:contents [&>*]:shrink-0">
        <DateRangePicker
          allowAll
          value={{ from: filters.from, to: filters.to }}
          onChange={({ from, to }) => onChange({ from, to })}
        />
        <CategoryPicker
          allLabel="All categories"
          value={filters.category}
          onSelect={(next) => onChange({ category: next?.id })}
        >
          <Button
            variant="outline"
            size="sm"
            className={cn(filters.category != null && "border-primary")}
          >
            <Tag className="text-muted-foreground" />
            {category?.name ??
              (filters.category === NO_CATEGORY ? "No category" : "All categories")}
            <ChevronDown className="text-muted-foreground" />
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
            className={cn("h-9 w-auto gap-2 font-medium", filters.type && "border-primary")}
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
        {(choices.length > 1 || filters.account) && (
          <Select
            value={!filters.account ? ALL : isGone ? "" : String(filters.account)}
            onValueChange={(value) =>
              onChange({ account: value === ALL ? undefined : Number(value) })
            }
          >
            <SelectTrigger
              aria-label="Account"
              className={cn(
                "h-9 w-auto max-w-44 gap-2 font-medium",
                filters.account && "border-primary",
              )}
            >
              <SelectValue placeholder="Deleted account" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All accounts</SelectItem>
              {choices.map((account) => (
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
        {active > 1 && (
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onClear}>
            Clear
          </Button>
        )}
      </div>
    </div>
  );
}
