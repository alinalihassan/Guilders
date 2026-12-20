import type { Budgets } from "@guilders/api/types";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Goal } from "lucide-react";

import { BudgetBar } from "@/components/budgets/budget-bar";
import { BudgetSetup } from "@/components/budgets/budget-setup";
import { CategoryColorIcon } from "@/components/common/category-color-icon";
import { EmptyState, ErrorState } from "@/components/common/empty-state";
import { InlineNumber } from "@/components/common/inline-fields";
import { Money } from "@/components/common/money";
import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDialog } from "@/hooks/useDialog";
import { budgetState, monthProgress, suggestBudget } from "@/lib/budgets";
import { addMonths, formatDay, formatMonth, monthRange, today } from "@/lib/date-range";
import { currencyDigits } from "@/lib/money";
import { useCategories } from "@/lib/queries/useCategories";
import { budgetsOptions, useBudgets, useSetBudgets } from "@/lib/queries/useInsights";
import { NO_CATEGORY } from "@/lib/queries/useTransactions";
import { searchParams, yearMonth } from "@/lib/search-params";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/(pages)/(protected)/budgets/")({
  head: () => ({ meta: [{ title: "Budgets · Guilders" }] }),
  validateSearch: searchParams({ month: yearMonth }),
  loader: ({ context }) => {
    if (typeof document === "undefined") return;
    void context.queryClient.prefetchQuery(budgetsOptions(today().slice(0, 7)));
  },
  component: BudgetsPage,
});

const ROW_LINK =
  "focus-visible:ring-ring min-w-0 truncate rounded font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2";

function BudgetsPage() {
  const thisMonth = today().slice(0, 7);
  const { month: asked = thisMonth } = Route.useSearch();
  const month = asked > thisMonth ? thisMonth : asked;
  const navigate = Route.useNavigate();
  const { data, isPlaceholderData, isError, refetch } = useBudgets(month);
  const { open: openImport } = useDialog("import");
  const go = (next: string) =>
    navigate({ search: { month: next === thisMonth ? undefined : next }, replace: true });
  const canStart = data?.others.some((item) => item.category_id != null && item.usual > 0);

  return (
    <>
      <PageHeader title="Budgets">
        {!!data?.budgets.length && (
          <div className="flex items-center gap-0.5">
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground w-8 px-0"
              aria-label="The month before"
              onClick={() => go(addMonths(month, -1))}
            >
              <ChevronLeft />
            </Button>
            <span className="min-w-24 text-center text-sm font-medium" aria-live="polite">
              {month === thisMonth ? "This month" : formatMonth(month)}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground w-8 px-0"
              aria-label="The month after"
              disabled={month === thisMonth}
              onClick={() => go(addMonths(month, 1))}
            >
              <ChevronRight />
            </Button>
          </div>
        )}
      </PageHeader>

      {isError ? (
        <ErrorState what="your budgets" onRetry={refetch} />
      ) : !data ? (
        <div className="grid grid-cols-1 gap-5">
          <Skeleton className="h-36 rounded-xl" />
          <Skeleton className="h-96 rounded-xl" />
        </div>
      ) : data.budgets.length ? (
        <div
          className={cn(
            "grid grid-cols-1 gap-5 transition-opacity",
            isPlaceholderData && "opacity-60",
          )}
        >
          <Summary data={data} month={month} />
          <BudgetRows data={data} month={month} />
          <Others data={data} month={month} />
        </div>
      ) : canStart ? (
        <BudgetSetup data={data} />
      ) : (
        <EmptyState
          icon={Goal}
          title="No budgets yet"
          description="Once there's a full month of spending, this page suggests budgets based on it. You can also set them yourself."
        >
          <Button onClick={() => openImport({})}>Import a statement</Button>
          <Button variant="outline" asChild>
            <Link to="/settings/categories">Set them yourself</Link>
          </Button>
        </EmptyState>
      )}
    </>
  );
}

function Summary({ data, month }: { data: Budgets; month: string }) {
  const { currency, total, outside, usual_income } = data;
  const { gone, daysLeft } = monthProgress(month);
  const { left, free } = budgetState(total);
  const isOver = left < 0;
  const isNow = daysLeft > 0;
  // What has no budget is usually spent all the same.
  const kept = usual_income - total.budget - outside.usual;
  const money = (value: number) => (
    <Money value={value} currency={currency} cents={false} className="text-foreground" />
  );
  return (
    <Panel>
      <p className="text-3xl font-semibold tracking-tight text-balance">
        <Money value={Math.abs(left)} currency={currency} smallCents />{" "}
        <span className="text-muted-foreground text-xl font-normal tracking-normal">
          {isOver ? "over your budgets" : isNow ? "left to spend" : "left over"}
        </span>
      </p>
      <BudgetBar {...total} gone={gone} className="mt-4 h-2.5" />
      <p className="text-muted-foreground mt-3 text-sm text-pretty">
        {money(total.spent)} of {money(total.budget)} is spent
        {total.upcoming > 0 && <>, and {money(total.upcoming)} in bills is still to come</>}.
        {isNow && free > 0 && (
          <>
            {" "}
            You can spend {money(free / daysLeft)} a day until {formatDay(monthRange(month).to)}.
          </>
        )}
        {isNow && !isOver && free < 0 && <> Those bills take you {money(-free)} over.</>}
      </p>
      {(outside.spent > 0 || (isNow && usual_income > 0)) && (
        <p className="text-muted-foreground mt-1 text-sm text-pretty">
          {outside.spent > 0 && (
            <>Another {money(outside.spent)} went to things without a budget.</>
          )}
          {isNow && usual_income > 0 && (
            <>
              {" "}
              {kept >= 0 ? (
                <>Keep to your budgets and about {money(kept)} of your usual income is left.</>
              ) : (
                <>
                  Even within your budgets, you'd spend {money(-kept)} more than usually comes in.
                </>
              )}
            </>
          )}
        </p>
      )}
    </Panel>
  );
}

function BudgetRows({ data, month }: { data: Budgets; month: string }) {
  const { currency, budgets } = data;
  const { data: categories } = useCategories();
  const { mutate } = useSetBudgets();
  const { gone } = monthProgress(month);
  const digits = currencyDigits(currency);
  const nameOf = (id: number | null) => categories?.find((item) => item.id === id)?.name;
  return (
    <Panel
      title="Your budgets"
      action={gone < 1 && <p className="text-muted-foreground text-xs">The notch is today</p>}
    >
      <ul className="grid gap-5">
        {budgets.map((item) => {
          const { category_id, within_id, budget, spent, upcoming, usual } = item;
          const { left, free, status } = budgetState(item);
          const name = nameOf(category_id) ?? "";
          return (
            <li key={category_id} className="flex gap-3 text-sm">
              <CategoryColorIcon
                category={categories?.find((candidate) => candidate.id === category_id)}
                size="lg"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <Link
                    to="/transactions"
                    search={{ ...monthRange(month), category: category_id }}
                    className={ROW_LINK}
                  >
                    {name}
                  </Link>
                  <span className="shrink-0">
                    <Money
                      value={Math.abs(left)}
                      currency={currency}
                      cents={left !== 0 && Math.abs(left) < 1}
                      className="font-medium"
                    />{" "}
                    <span className={left < 0 ? "text-destructive" : "text-muted-foreground"}>
                      {left < 0 ? "over" : "left"}
                    </span>
                  </span>
                </div>
                <BudgetBar {...item} gone={gone} className="mt-1.5" />
                <div className="text-muted-foreground mt-1 flex min-h-7 flex-wrap items-center justify-between gap-x-3 text-xs">
                  <span className="flex items-center">
                    <Money value={spent} currency={currency} cents={false} />
                    <span className="ml-1">of</span>
                    <InlineNumber
                      value={budget}
                      label={`the monthly budget for ${name}`}
                      decimals={digits}
                      onSave={(next) =>
                        mutate([{ category_id, budget: next > 0 ? next.toFixed(digits) : null }])
                      }
                      // Emptying it, or typing zero, takes the budget away.
                      onClear={() => mutate([{ category_id, budget: null }])}
                      className="text-foreground h-7 max-w-28 px-1 text-xs underline decoration-dotted underline-offset-4"
                    >
                      <Money value={budget} currency={currency} cents={budget % 1 !== 0} />
                    </InlineNumber>
                    {within_id != null && <span>, part of {nameOf(within_id)}</span>}
                  </span>
                  <span>
                    {upcoming > 0 ? (
                      <span className={cn(status === "short" && "text-attention")}>
                        <Money value={upcoming} currency={currency} cents={false} /> still to come
                        {status === "short" && (
                          <>
                            , <Money value={-free} currency={currency} cents={false} /> too much
                          </>
                        )}
                      </span>
                    ) : (
                      usual > 0 && (
                        <>
                          Usually <Money value={usual} currency={currency} cents={false} />
                        </>
                      )
                    )}
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** What is spent outside the budgets, with a budget one click away. */
function Others({ data, month }: { data: Budgets; month: string }) {
  const { currency, others } = data;
  const { data: categories } = useCategories();
  const { mutate, isPending, variables } = useSetBudgets();
  return (
    <Panel
      title="Without a budget"
      action={
        <Link
          to="/settings/categories"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded text-sm outline-none focus-visible:ring-2"
        >
          All categories
        </Link>
      }
    >
      {others.length === 0 ? (
        <p className="text-muted-foreground py-4 text-center text-sm">
          Everything you spend has a budget.
        </p>
      ) : (
        <ul className="-mx-2">
          {others.map(({ category_id, spent, usual }) => {
            const category = categories?.find((item) => item.id === category_id);
            const suggested = suggestBudget(usual || spent);
            return (
              <li
                key={category_id ?? "none"}
                className="hover:bg-muted/70 flex min-h-13 items-center gap-3 rounded-lg px-2 text-sm"
              >
                <CategoryColorIcon category={category} size="lg" />
                <span className="flex min-w-0 flex-1 flex-col items-start">
                  <Link
                    to="/transactions"
                    search={{ ...monthRange(month), category: category_id ?? NO_CATEGORY }}
                    className={cn(ROW_LINK, "max-w-full")}
                  >
                    {category?.name ?? "No category"}
                  </Link>
                  <span className="text-muted-foreground text-xs">
                    <Money value={spent} currency={currency} cents={false} />
                    <span className={cn(usual > 0 && "max-sm:hidden")}> spent</span>
                    {usual > 0 && (
                      <>
                        , usually <Money value={usual} currency={currency} cents={false} />
                      </>
                    )}
                  </span>
                </span>
                {category_id != null && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 shrink-0 gap-1 px-2.5"
                    disabled={isPending}
                    pending={isPending && variables[0]?.category_id === category_id}
                    aria-label={`Budget ${suggested} a month for ${category?.name}`}
                    onClick={() => mutate([{ category_id, budget: String(suggested) }])}
                  >
                    Budget
                    <Money value={suggested} currency={currency} cents={false} />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
