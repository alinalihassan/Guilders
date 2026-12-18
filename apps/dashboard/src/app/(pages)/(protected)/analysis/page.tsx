import type { CashFlow } from "@guilders/api/types";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ChartPie } from "lucide-react";
import { z } from "zod";

import { CashFlowChart } from "@/components/charts/cash-flow-chart";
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
import { type DateRange, monthRange, presetRange, today } from "@/lib/date-range";
import { formatPercent } from "@/lib/money";
import { useCategories } from "@/lib/queries/useCategories";
import { useBudgets, useCashFlow } from "@/lib/queries/useInsights";
import { useMerchants } from "@/lib/queries/useMerchants";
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
  const range: DateRange =
    search.from && search.to && search.from <= search.to
      ? { from: search.from, to: search.to }
      : presetRange("12-months");
  const { data, isPlaceholderData, isError, refetch } = useCashFlow(range);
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
            <Headline data={data} />
            <div className="mt-6">
              <CashFlowChart
                months={data.months}
                currency={data.currency}
                onSelect={(month) => setRange(monthRange(month))}
              />
            </div>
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

function Headline({ data }: { data: CashFlow }) {
  const kept = data.income - data.spending;
  const spendingChange = data.spending - data.previous_spending;
  const overspent = data.months.filter((item) => item.spending > item.income).length;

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
        <Money value={data.income} currency={data.currency} cents="auto" /> in and{" "}
        <Money value={data.spending} currency={data.currency} cents="auto" /> out.
        {data.previous_spending > 0 && (
          <>
            {" "}
            Spending is{" "}
            <Money value={Math.abs(spendingChange)} currency={data.currency} cents="auto" />{" "}
            {spendingChange > 0 ? "higher" : "lower"} than the period before.
          </>
        )}
        {data.months.length > 1 &&
          overspent > 0 &&
          ` You overspent in ${overspent} of ${data.months.length} months.`}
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
  const month = range.from.slice(0, 7);
  const whole = monthRange(month);
  // The month that is still going runs until today.
  const isMonth = range.from === whole.from && (range.to === whole.to || range.to === today());
  const { data: budgets } = useBudgets(isMonth ? month : undefined);
  const buckets = show === "spending" ? data.spending_categories : data.income_categories;
  const total = show === "spending" ? data.spending : data.income;
  const rows = buckets.filter((item) => Math.abs(item.amount) >= 0.005);
  const largest = Math.max(1, ...rows.map((item) => item.amount));
  const hasPrevious = (show === "spending" ? data.previous_spending : data.previous_income) > 0;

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
              isMonth && budgets?.budgets.find((candidate) => candidate.category_id === item.id);
            const left = budget ? budget.budget - budget.spent : 0;
            return (
              <li key={item.id ?? "none"}>
                <Link
                  to="/transactions"
                  search={{ ...range, category: item.id ?? undefined }}
                  className="hover:bg-muted focus-visible:ring-ring -mx-2 flex items-center gap-3 rounded-lg px-2 py-2 text-sm outline-none focus-visible:ring-2"
                >
                  <CategoryColorIcon category={category} size="lg" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate font-medium">
                        {category?.name ?? "No category"}
                      </span>
                      <span className="text-muted-foreground text-xs">
                        {total > 0 && item.amount > 0 && formatPercent(item.amount / total)}
                        {budget && (
                          <>
                            {" · "}
                            <Money
                              value={Math.abs(left)}
                              currency={data.currency}
                              cents={false}
                            />{" "}
                            <span className={cn(left < 0 && "text-destructive")}>
                              {left < 0 ? "over budget" : "left"}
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
