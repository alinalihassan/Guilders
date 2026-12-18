import { useState } from "react";

import { Money, useMoneyText } from "@/components/common/money";
import { averageMonth } from "@/lib/cash-flow";
import { type DateRange, formatMonth, monthOf, monthSoFar } from "@/lib/date-range";
import { useMonths } from "@/lib/queries/useInsights";
import type { TransactionFilters } from "@/lib/queries/useTransactions";
import { cn } from "@/lib/utils";

const HEIGHT = 56;

/** A year of one category or merchant in small bars. Click one to see that month. */
export function MonthStrip({
  filters,
  onSelect,
}: {
  filters: TransactionFilters;
  onSelect: (range: Partial<DateRange>) => void;
}) {
  const { data, isPlaceholderData, isError } = useMonths(filters);
  const [active, setActive] = useState<string | null>(null);
  const money = useMoneyText();

  if (!data) return isError ? null : <div className="mt-5 h-[110px]" aria-busy />;
  // One correction from an employer doesn't make a salary something you spend on.
  const total = (side: "income" | "spending") =>
    data.months.reduce((sum, item) => sum + item[side], 0);
  const spent = total("spending") >= total("income");
  const valueOf = (item: (typeof data.months)[number]) => (spent ? item.spending : item.income);
  const top = Math.max(...data.months.map(valueOf));
  if (top <= 0) return null;

  const chosen = monthOf(filters);
  const shown = data.months.find((item) => item.month === (active ?? chosen));
  const average = averageMonth(data.months, valueOf);

  return (
    <div className={cn("mt-5 transition-opacity", isPlaceholderData && "opacity-60")}>
      <p className="text-muted-foreground h-5 text-sm">
        {shown ? (
          <>
            <Money
              value={valueOf(shown)}
              currency={data.currency}
              className="text-foreground font-medium"
            />{" "}
            {spent ? "spent" : "received"} in {formatMonth(shown.month)}
          </>
        ) : average != null ? (
          <>
            <Money
              value={average}
              currency={data.currency}
              cents="auto"
              className="text-foreground font-medium"
            />{" "}
            {spent ? "spent" : "received"} in an average month
          </>
        ) : (
          "The last 12 months"
        )}
      </p>
      <div className="mt-3 flex gap-1 sm:gap-2" onPointerLeave={() => setActive(null)}>
        {data.months.map((item) => {
          const value = Math.max(0, valueOf(item));
          const isChosen = item.month === chosen;
          return (
            <button
              key={item.month}
              type="button"
              aria-pressed={isChosen}
              className="group focus-visible:ring-ring min-w-0 flex-1 cursor-pointer rounded-md outline-none focus-visible:ring-2"
              onPointerEnter={() => setActive(item.month)}
              onFocus={() => setActive(item.month)}
              onBlur={() => setActive(null)}
              onClick={() =>
                onSelect(isChosen ? { from: undefined, to: undefined } : monthSoFar(item.month))
              }
            >
              <span className="sr-only">
                {formatMonth(item.month)}: {money(valueOf(item), data.currency)}
              </span>
              <span className="flex items-end" style={{ height: HEIGHT }}>
                <span
                  className={cn(
                    "mx-auto w-full max-w-7 rounded-[4px] transition-opacity",
                    value === 0 ? "bg-muted" : spent ? "bg-chart-spending" : "bg-chart-income",
                    chosen && !isChosen && "opacity-40 group-hover:opacity-80",
                    !chosen && "group-hover:opacity-80",
                  )}
                  style={{ height: Math.max(3, (value / top) * HEIGHT) }}
                />
              </span>
              <span
                aria-hidden
                className={cn(
                  "text-muted-foreground mt-1.5 block truncate text-center text-xs",
                  isChosen && "text-foreground font-medium",
                )}
              >
                <span className="max-sm:hidden">{formatMonth(item.month, "short")}</span>
                <span className="sm:hidden">{formatMonth(item.month, "short").slice(0, 1)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
