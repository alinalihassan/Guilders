import type { Budgets } from "@guilders/api/types";
import { useState } from "react";

import { CategoryColorIcon } from "@/components/common/category-color-icon";
import { InlineNumber } from "@/components/common/inline-fields";
import { Money } from "@/components/common/money";
import { Panel } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { suggestBudget } from "@/lib/budgets";
import { currencyDigits } from "@/lib/money";
import { useCategories } from "@/lib/queries/useCategories";
import { useSetBudgets } from "@/lib/queries/useInsights";
import { cn } from "@/lib/utils";

/** The first budgets, filled in with what is usually spent. */
export function BudgetSetup({ data }: { data: Budgets }) {
  const { data: categories } = useCategories();
  const { mutate, isPending } = useSetBudgets();
  const [amounts, setAmounts] = useState<Record<number, number>>({});
  const [skipped, setSkipped] = useState<number[]>([]);
  const digits = currencyDigits(data.currency);
  const rows = data.others.flatMap(({ category_id, usual }) =>
    category_id == null || usual <= 0
      ? []
      : [
          {
            id: category_id,
            usual,
            amount: amounts[category_id] ?? suggestBudget(usual),
            isOn: !skipped.includes(category_id),
          },
        ],
  );
  const chosen = rows.filter((row) => row.isOn);
  const total = chosen.reduce((sum, row) => sum + row.amount, 0);
  // What is left out is usually spent all the same.
  const unplanned = data.outside.usual - chosen.reduce((sum, row) => sum + row.usual, 0);
  const kept = data.usual_income - total - unplanned;

  return (
    <Panel title="Start with what you usually spend">
      <p className="text-muted-foreground -mt-2 mb-4 text-sm text-pretty">
        These come from your last months. Lower the ones you want to spend less on, and leave out
        what you don't want to keep an eye on.
      </p>
      <ul className="-mx-2">
        {rows.map((row) => {
          const category = categories?.find((item) => item.id === row.id);
          return (
            <li key={row.id} className="hover:bg-muted/70 flex items-center rounded-lg pr-2">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-2 py-2 text-sm">
                <Checkbox
                  checked={row.isOn}
                  onCheckedChange={(isOn) =>
                    setSkipped((list) =>
                      isOn ? list.filter((id) => id !== row.id) : [...list, row.id],
                    )
                  }
                />
                <CategoryColorIcon category={category} size="lg" />
                <span className={cn("min-w-0 flex-1", !row.isOn && "opacity-50")}>
                  <span className="block truncate font-medium">{category?.name ?? "\u00a0"}</span>
                  <span className="text-muted-foreground block text-xs">
                    Usually <Money value={row.usual} currency={data.currency} cents={false} />
                  </span>
                </span>
              </label>
              <InlineNumber
                value={row.amount}
                label={`the budget for ${category?.name}`}
                decimals={digits}
                positive
                onSave={(amount) => setAmounts((all) => ({ ...all, [row.id]: amount }))}
                className={cn(
                  "bg-muted h-8 w-28 shrink-0 text-right text-sm font-medium",
                  !row.isOn && "opacity-50",
                )}
              >
                <Money value={row.amount} currency={data.currency} cents={row.amount % 1 !== 0} />
              </InlineNumber>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t pt-4">
        <p className="text-muted-foreground text-sm">
          <Money
            value={total}
            currency={data.currency}
            cents={false}
            className="text-foreground font-medium"
          />{" "}
          a month
          {data.usual_income > 0 && (
            <>
              {kept >= 0 ? ". About " : ". You'd spend "}
              <Money value={Math.abs(kept)} currency={data.currency} cents={false} />
              {kept >= 0 ? " of your usual income is left." : " more than usually comes in."}
            </>
          )}
        </p>
        <Button
          disabled={!chosen.length}
          pending={isPending}
          onClick={() =>
            mutate(
              chosen.map((row) => ({ category_id: row.id, budget: row.amount.toFixed(digits) })),
            )
          }
        >
          {chosen.length === 1 ? "Set 1 budget" : `Set ${chosen.length} budgets`}
        </Button>
      </div>
    </Panel>
  );
}
