import type { Budgets } from "@guilders/api/types";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { CategoryColorIcon } from "@/components/common/category-color-icon";
import { Money } from "@/components/common/money";
import type { DateRange } from "@/lib/date-range";
import { useCategories } from "@/lib/queries/useCategories";
import { cn } from "@/lib/utils";

const SHOWN = 6;

/** Each budget with what is left of it. The notch is where you would be when spending evenly. */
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
          to="/settings/categories"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded text-xs outline-none focus-visible:ring-2"
        >
          Change
        </Link>
      </div>
      <ul className="grid gap-1">
        {(showAll ? budgets : budgets.slice(0, SHOWN)).map(({ category_id, budget, spent }) => {
          const category = categories?.find((item) => item.id === category_id);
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
                  <span className="relative mt-1.5 block">
                    <span className="bg-muted block h-1.5 overflow-hidden rounded-full">
                      <span
                        className={cn(
                          "block h-full rounded-full transition-[width] duration-500",
                          isOver ? "bg-destructive" : "bg-chart-income",
                        )}
                        style={{ width: `${Math.min(1, spent / budget) * 100}%` }}
                      />
                    </span>
                    {daysGone < 1 && (
                      <span
                        aria-hidden
                        className="bg-foreground/45 absolute -inset-y-0.5 w-0.5 rounded-full"
                        style={{ left: `${daysGone * 100}%` }}
                      />
                    )}
                  </span>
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
