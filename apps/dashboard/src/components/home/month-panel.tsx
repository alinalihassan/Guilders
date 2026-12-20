import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { PaceChart } from "@/components/charts/pace-chart";
import { CategoryColorIcon } from "@/components/common/category-color-icon";
import { Money } from "@/components/common/money";
import { Panel } from "@/components/common/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { useDialog } from "@/hooks/useDialog";
import { monthProgress } from "@/lib/budgets";
import {
  formatDay,
  formatMonth,
  fromDay,
  monthRange,
  monthSoFar,
  presetRange,
  today,
} from "@/lib/date-range";
import { useCategories } from "@/lib/queries/useCategories";
import { useBudgets, useCashFlow, useRecurring, useSpendingPace } from "@/lib/queries/useInsights";
import { NO_CATEGORY } from "@/lib/queries/useTransactions";
import { expectedIncome } from "@/lib/recurring";

import { BudgetList } from "./budget-list";

const MAX_QUIET_DAYS = 14;
const daysSince = (day: string) => (Date.now() - fromDay(day).getTime()) / 86_400_000;

/** Where this month stands. Falls back to the latest month that has transactions. */
export function MonthPanel() {
  const year = useCashFlow(presetRange("12-months"));
  const thisMonth = today().slice(0, 7);
  // It nearly always is this month, so ask for that one while the year is still on its way.
  const month = year.data
    ? year.data.months.findLast((item) => item.income || item.spending)?.month
    : thisMonth;
  const { data } = useCashFlow(month ? monthRange(month) : undefined);
  const { data: pace } = useSpendingPace(month);
  const { data: budgets } = useBudgets(month);
  const { data: categories } = useCategories();
  const { data: recurring } = useRecurring();
  const { open: openImport } = useDialog("import");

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
  const top = data.spending_categories.filter((item) => item.amount > 0).slice(0, 4);
  const largest = top[0]?.amount ?? 1;
  const range = monthRange(month);
  const isNow = month === thisMonth;
  const coming = isNow ? expectedIncome(recurring ?? []) : null;
  // The first days of a month are often still empty. A whole month without anything is not.
  const isBehind = daysSince(monthRange(month).to) > MAX_QUIET_DAYS;

  return (
    <Panel
      title={isNow ? "This month" : formatMonth(month)}
      action={
        <Link
          to="/analysis"
          search={monthSoFar(month)}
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
        {data.income > 0 ? (
          <>
            <Money value={data.income} currency={data.currency} cents="auto" /> in
          </>
        ) : (
          `Nothing came in${coming?.amount ? " yet" : ""}`
        )}
        , <Money value={data.spending} currency={data.currency} cents="auto" /> out
        {coming && coming.amount > 0 && (
          <>
            . <Money value={coming.amount} currency={data.currency} cents="auto" /> is expected{" "}
            {coming.days.length === 1 ? `on ${formatDay(coming.days[0]!)}` : "before it ends"}.
          </>
        )}
      </p>
      {pace && data.spending > 0 && <PaceChart pace={pace} month={month} />}
      {budgets?.budgets.length ? (
        <BudgetList budgets={budgets} range={range} daysGone={monthProgress(month).gone} />
      ) : (
        <ul className="mt-4 grid gap-1">
          {top.map((item) => {
            const category = categories?.find((candidate) => candidate.id === item.id);
            return (
              <li key={item.id ?? "none"}>
                <Link
                  to="/transactions"
                  search={{ ...range, category: item.id ?? NO_CATEGORY }}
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
          {budgets && top.length > 0 && (
            <li>
              <Link
                to="/budgets"
                className="text-muted-foreground hover:text-foreground focus-visible:ring-ring mt-1 inline-block rounded text-xs outline-none focus-visible:ring-2"
              >
                Set a monthly budget
              </Link>
            </li>
          )}
        </ul>
      )}
      {isBehind && (
        <p className="text-muted-foreground mt-4 border-t pt-4 text-sm">
          There's nothing newer than {formatMonth(month)}.{" "}
          <button
            type="button"
            onClick={() => openImport({})}
            className="text-foreground focus-visible:ring-ring cursor-pointer rounded font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2"
          >
            Import a newer statement
          </button>
        </p>
      )}
    </Panel>
  );
}
