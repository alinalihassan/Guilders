import type { Budgets } from "@guilders/api/types";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { BudgetBar } from "@/components/budgets/budget-bar";
import { CategoryColorIcon } from "@/components/common/category-color-icon";
import { Money } from "@/components/common/money";
import type { DateRange } from "@/lib/date-range";
import { useCategories } from "@/lib/queries/useCategories";

const SHOWN = 6;

/** The budgets closest to their limit, with what is left of each. */
export function BudgetList({
  budgets: { currency, budgets },
  range,
  daysGone,
}: {
  budgets: Budgets;
  range: DateRange;
  /** The part of the month that is over, from 0 to 1. */
  daysGone: number;
}) {
  const { data: categories } = useCategories();
  const [showAll, setShowAll] = useState(false);
  return (
    <div className="mt-4">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-muted-foreground text-xs font-medium">Budgets</h3>
        <Link
          to="/budgets"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded text-xs outline-none focus-visible:ring-2"
        >
          All budgets
        </Link>
      </div>
      <ul className="grid gap-1">
        {(showAll ? budgets : budgets.slice(0, SHOWN)).map((item) => {
          const { category_id, budget, spent } = item;
          const category = categories?.find((candidate) => candidate.id === category_id);
          const left = budget - spent;
          const isOver = left < 0;
          return (
            <li key={category_id}>
              <Link
                to="/transactions"
                search={{ ...range, category: category_id }}
                className="hover:bg-muted focus-visible:ring-ring -mx-2 flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm outline-none focus-visible:ring-2"
              >
                <CategoryColorIcon category={category} size="lg" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate">{category?.name}</span>
                    <span className="shrink-0">
                      <Money
                        value={Math.abs(left)}
                        currency={currency}
                        cents={left !== 0 && Math.abs(left) < 1}
                      />{" "}
                      <span className={isOver ? "text-destructive" : "text-muted-foreground"}>
                        {isOver ? "over" : "left"}
                      </span>
                    </span>
                  </span>
                  <BudgetBar {...item} gone={daysGone} className="mt-1.5" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {!showAll && budgets.length > SHOWN && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring mt-1 rounded text-xs outline-none focus-visible:ring-2"
        >
          Show {budgets.length - SHOWN} more
        </button>
      )}
    </div>
  );
}
