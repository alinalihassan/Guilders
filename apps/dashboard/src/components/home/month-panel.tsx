import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { CategoryColorIcon } from "@/components/common/category-color-icon";
import { Money } from "@/components/common/money";
import { Panel } from "@/components/common/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMonth, monthRange, presetRange, today } from "@/lib/date-range";
import { useCategories } from "@/lib/queries/useCategories";
import { useCashFlow } from "@/lib/queries/useInsights";

/** Where this month stands. Falls back to the latest month that has transactions. */
export function MonthPanel() {
  const year = useCashFlow(presetRange("12-months"));
  const thisMonth = today().slice(0, 7);
  const month = year.data?.months.findLast((item) => item.income || item.spending)?.month;
  const { data } = useCashFlow(month ? monthRange(month) : undefined);
  const { data: categories } = useCategories();

  if (year.isLoading || (month && !data)) {
    return (
      <Panel title="This month">
        <Skeleton className="h-56" />
      </Panel>
    );
  }
  if (!month || !data) {
    return (
      <Panel title="This month">
        <p className="text-muted-foreground py-10 text-center text-sm">
          Your income and spending will show up here.
        </p>
      </Panel>
    );
  }

  const kept = data.income - data.spending;
  const top = data.spending_categories.filter((item) => item.amount > 0).slice(0, 5);
  const largest = top[0]?.amount ?? 1;
  const range = monthRange(month);

  return (
    <Panel
      title={month === thisMonth ? "This month" : formatMonth(month)}
      action={
        <Link
          to="/analysis"
          className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm"
        >
          Analysis <ArrowRight className="size-3.5" />
        </Link>
      }
    >
      <p className="text-xl font-semibold tracking-tight text-balance">
        {kept >= 0 ? (
          <>
            You kept <Money value={kept} currency={data.currency} cents="auto" />
          </>
        ) : (
          <>
            <Money value={-kept} currency={data.currency} cents="auto" /> more went out than came in
          </>
        )}
      </p>
      <p className="text-muted-foreground mt-1 text-sm">
        <Money value={data.income} currency={data.currency} cents="auto" /> in,{" "}
        <Money value={data.spending} currency={data.currency} cents="auto" /> out
      </p>
      <ul className="mt-5 grid gap-1">
        {top.map((item) => {
          const category = categories?.find((candidate) => candidate.id === item.id);
          return (
            <li key={item.id ?? "none"}>
              <Link
                to="/transactions"
                search={{ ...range, category: item.id ?? undefined }}
                className="hover:bg-muted focus-visible:ring-ring -mx-2 flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm outline-none focus-visible:ring-2"
              >
                <CategoryColorIcon category={category} size="lg" />
                <span className="min-w-0 flex-1">
                  <span className="flex justify-between gap-3">
                    <span className="truncate">{category?.name ?? "No category"}</span>
                    <Money value={item.amount} currency={data.currency} cents="auto" />
                  </span>
                  <span className="bg-muted mt-1.5 block h-1 overflow-hidden rounded-full">
                    <span
                      className="bg-chart-spending block h-full rounded-full"
                      style={{ width: `${(item.amount / largest) * 100}%` }}
                    />
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
