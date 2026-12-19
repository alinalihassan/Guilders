import type { CashFlow } from "@guilders/api/types";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ChartPie } from "lucide-react";
import { z } from "zod";

import { CashFlowChart } from "@/components/charts/cash-flow-chart";
import { PaceChart } from "@/components/charts/pace-chart";
import { CategoryColorIcon } from "@/components/common/category-color-icon";
import { DateRangePicker } from "@/components/common/date-range-picker";
import { EmptyState, ErrorState } from "@/components/common/empty-state";
import { MerchantLogo } from "@/components/common/merchant-logo";
import { Money } from "@/components/common/money";
import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { Segmented } from "@/components/common/segmented";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDialog } from "@/hooks/useDialog";
import { monthsWithData, overspentMonths } from "@/lib/cash-flow";
import { type DateRange, monthOf, monthSoFar, presetRange } from "@/lib/date-range";
import { formatPercent } from "@/lib/money";
import { useCategories } from "@/lib/queries/useCategories";
import { useBudgets, useCashFlow, useSpendingPace } from "@/lib/queries/useInsights";
import { useMerchants } from "@/lib/queries/useMerchants";
import { NO_CATEGORY } from "@/lib/queries/useTransactions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/(pages)/(protected)/analysis/")({
  head: () => ({ meta: [{ title: "Analysis · Guilders" }] }),
  validateSearch: z.object({
    from: z.iso.date().optional().catch(undefined),
    to: z.iso.date().optional().catch(undefined),
    show: z.enum(["income"]).optional().catch(undefined),
  }),
  component: AnalysisPage,
});

function AnalysisPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { open: openImport } = useDialog("import");
  const chosen: DateRange =
    search.from && search.to && search.from <= search.to
      ? { from: search.from, to: search.to }
      : presetRange("12-months");
  const month = monthOf(chosen);
  const range = month ? monthSoFar(month) : chosen;
  const { data, isPlaceholderData, isError, refetch } = useCashFlow(range);
  const { data: pace } = useSpendingPace(month);
  const setRange = (next: Partial<DateRange>) =>
    navigate({ search: (current) => ({ ...current, ...next }) });
  const isEmpty = data && data.income === 0 && data.spending === 0;

  return (
    <>
      <PageHeader title="Analysis">
        <DateRangePicker value={range} onChange={setRange} />
      </PageHeader>

      {isError ? (
        <ErrorState what="your analysis" onRetry={refetch} />
      ) : !data ? (
        <div className="grid grid-cols-1 gap-5">
          <Skeleton className="h-[440px] rounded-xl" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      ) : isEmpty ? (
        <EmptyState
          icon={ChartPie}
          title="Nothing to analyze in this period"
          description="Choose another period, or import a statement that covers this one."
        >
          <Button onClick={() => openImport({})}>Import a statement</Button>
        </EmptyState>
      ) : (
        <div
          className={cn(
            "grid grid-cols-1 gap-5 transition-opacity",
            isPlaceholderData && "opacity-60",
          )}
        >
          <Panel>
            <Headline data={data} compare={!month} />
            {month ? (
              // One pair of bars says little; how the month went by says more.
              pace ? (
                <PaceChart pace={pace} month={month} height={220} />
              ) : (
                <Skeleton className="mt-4 h-[248px]" />
              )
            ) : (
              <div className="mt-6">
                <CashFlowChart
                  months={monthsWithData(data.months)}
                  currency={data.currency}
                  onSelect={(picked) => setRange(monthSoFar(picked))}
                />
              </div>
            )}
          </Panel>
          <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
            <Categories
              data={data}
              range={range}
              show={search.show ?? "spending"}
              onShow={(show) =>
                navigate({
                  search: (current) => ({
                    ...current,
                    show: show === "income" ? "income" : undefined,
                  }),
                })
              }
            />
            <Merchants data={data} range={range} />
          </div>
        </div>
      )}
    </>
  );
}

function Headline({
  data,
  compare,
}: {
  data: CashFlow;
  /** Off when the chart below already does it. */
  compare: boolean;
}) {
  const kept = data.income - data.spending;
  const spendingChange = data.spending - data.previous_spending;
  const { over, of } = overspentMonths(data.months);

  return (
    <>
      <p className="text-3xl font-semibold tracking-tight text-balance">
        {kept >= 0 ? (
          <>
            <Money value={kept} currency={data.currency} smallCents />{" "}
            <span className="text-muted-foreground text-xl font-normal tracking-normal">
              kept{data.income > 0 && `, ${formatPercent(kept / data.income)} of what came in`}
            </span>
          </>
        ) : (
          <>
            <Money value={-kept} currency={data.currency} smallCents />{" "}
            <span className="text-muted-foreground text-xl font-normal tracking-normal">
              more spent than came in
            </span>
          </>
        )}
      </p>
      <p className="text-muted-foreground mt-1.5 text-sm">
        {data.income > 0 ? (
          <>
            <Money value={data.income} currency={data.currency} cents="auto" /> came in and{" "}
          </>
        ) : (
          "Nothing came in and "
        )}
        <Money value={data.spending} currency={data.currency} cents="auto" /> went out.
        {compare && data.previous_complete && data.previous_spending > 0 && (
          <>
            {" "}
            Spending is{" "}
            <Money value={Math.abs(spendingChange)} currency={data.currency} cents="auto" />{" "}
            {spendingChange > 0 ? "higher" : "lower"} than the period before.
          </>
        )}
        {of > 1 && over > 0 && ` You overspent in ${over} of ${of} full months.`}
      </p>
    </>
  );
}

function Categories({
  data,
  range,
  show,
  onShow,
}: {
  data: CashFlow;
  range: DateRange;
  show: "spending" | "income";
  onShow: (show: "spending" | "income") => void;
}) {
  const { data: categories } = useCategories();
  const month = monthOf(range);
  const { data: budgets } = useBudgets(month);
  const buckets = show === "spending" ? data.spending_categories : data.income_categories;
  const total = show === "spending" ? data.spending : data.income;
  const rows = buckets.filter((item) => Math.abs(item.amount) >= 0.005);
  const largest = Math.max(1, ...rows.map((item) => item.amount));
  const hasPrevious =
    data.previous_complete &&
    (show === "spending" ? data.previous_spending : data.previous_income) > 0;

  return (
    <Panel
      title="Categories"
      action={
        <Segmented
          label="Show"
          value={show}
          onChange={onShow}
          options={[
            { value: "spending", label: "Money out" },
            { value: "income", label: "Money in" },
          ]}
        />
      }
    >
      {rows.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center text-sm">Nothing in this period.</p>
      ) : (
        <ul className="grid gap-0.5">
          {rows.map((item) => {
            const category = categories?.find((candidate) => candidate.id === item.id);
            const budget =
              month && budgets?.budgets.find((candidate) => candidate.category_id === item.id);
            const left = budget ? budget.budget - budget.spent : 0;
            return (
              <li key={item.id ?? "none"}>
                <Link
                  to="/transactions"
                  search={{ ...range, category: item.id ?? NO_CATEGORY }}
                  className="hover:bg-muted focus-visible:ring-ring -mx-2 flex items-center gap-3 rounded-lg px-2 py-2 text-sm outline-none focus-visible:ring-2"
                >
                  <CategoryColorIcon category={category} size="lg" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate font-medium">
                        {category?.name ?? "No category"}
                      </span>
                      <span className="text-muted-foreground shrink-0 text-xs">
                        <span className={cn(budget && "max-sm:hidden")}>
                          {total > 0 && item.amount > 0 && formatPercent(item.amount / total)}
                          {budget && " · "}
                        </span>
                        {budget && (
                          <>
                            <Money value={Math.abs(left)} currency={data.currency} cents={false} />{" "}
                            <span className={cn(left < 0 && "text-destructive")}>
                              {left < 0 ? "over" : "left"}
                            </span>
                          </>
                        )}
                      </span>
                      <Money
                        value={item.amount}
                        currency={data.currency}
                        cents="auto"
                        className="ml-auto font-medium"
                      />
                    </span>
                    <span className="bg-muted mt-1.5 block h-1 overflow-hidden rounded-full">
                      <span
                        className={cn(
                          "block h-full rounded-full",
                          show === "spending" ? "bg-chart-spending" : "bg-chart-income",
                        )}
                        style={{ width: `${Math.max(0, (item.amount / largest) * 100)}%` }}
                      />
                    </span>
                  </span>
                  {hasPrevious && (
                    <Change
                      amount={item.amount}
                      previous={item.previous}
                      currency={data.currency}
                    />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {hasPrevious && rows.length > 0 && (
        <p className="text-muted-foreground mt-3 text-xs">
          Arrows compare with the same number of days before.
        </p>
      )}
    </Panel>
  );
}

function Change({
  amount,
  previous,
  currency,
}: {
  amount: number;
  previous: number;
  currency: string;
}) {
  const difference = amount - previous;
  return (
    <span className="text-muted-foreground hidden w-20 items-center justify-end gap-0.5 text-xs sm:flex">
      {Math.abs(difference) < 1 ? (
        "Same"
      ) : (
        <>
          {difference > 0 ? (
            <ArrowUp className="size-3" aria-label="Up" />
          ) : (
            <ArrowDown className="size-3" aria-label="Down" />
          )}
          <Money value={Math.abs(difference)} currency={currency} cents={false} />
        </>
      )}
    </span>
  );
}

function Merchants({ data, range }: { data: CashFlow; range: DateRange }) {
  const { data: merchants } = useMerchants();
  return (
    <Panel title="Where you spent the most">
      {data.merchants.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center text-sm">
          No merchants in this period.
        </p>
      ) : (
        <ul className="grid gap-0.5">
          {data.merchants.map((item) => {
            const merchant = merchants?.find((candidate) => candidate.id === item.id);
            return (
              <li key={item.id}>
                <Link
                  to="/transactions"
                  search={{ ...range, merchant: item.id ?? undefined }}
                  className="hover:bg-muted focus-visible:ring-ring -mx-2 flex items-center gap-3 rounded-lg px-2 py-2 text-sm outline-none focus-visible:ring-2"
                >
                  <MerchantLogo
                    key={merchant?.logo_url}
                    name={merchant?.name ?? ""}
                    logoUrl={merchant?.logo_url}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{merchant?.name}</span>
                    <span className="text-muted-foreground text-xs">
                      {item.count} {item.count === 1 ? "payment" : "payments"}
                    </span>
                  </span>
                  <Money value={item.amount} currency={data.currency} cents="auto" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
