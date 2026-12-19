import { type ReactNode, useState } from "react";

import { LineChart, type Point } from "@/components/charts/line-chart";
import { Money } from "@/components/common/money";
import { Panel } from "@/components/common/panel";
import { Segmented } from "@/components/common/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { today } from "@/lib/date-range";
import { formatPercent } from "@/lib/money";
import {
  type Period,
  PERIODS,
  periodPastLabel,
  useBalanceHistory,
  useNetWorthHistory,
} from "@/lib/queries/useBalanceHistory";

/** A balance in large type with its history underneath. Without an account it shows net worth. */
export function BalancePanel({
  accountId,
  value,
  currency,
  caption,
  children,
}: {
  accountId?: number;
  value: number | undefined;
  currency: string;
  caption: string;
  children?: ReactNode;
}) {
  const [period, setPeriod] = useState<Period>("3M");
  const account = useBalanceHistory(accountId, period);
  const netWorth = useNetWorthHistory(accountId ? undefined : period);
  const { data, isLoading } = accountId ? account : netWorth;

  const points: Point[] = (data ?? []).map((item) => ({
    date: item.date.slice(0, 10),
    value: Number(item.balance),
  }));
  if (value != null && points.length) {
    if (points.at(-1)!.date === today()) points.pop();
    points.push({ date: today(), value });
  }
  const first = points[0]?.value;
  const change = first != null && value != null ? value - first : 0;

  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {value == null ? (
            <Skeleton className="h-10 w-48" />
          ) : (
            <p className="text-4xl font-semibold tracking-tight">
              <Money value={value} currency={currency} smallCents />{" "}
              <span className="text-muted-foreground text-xl font-normal tracking-normal">
                {caption}
              </span>
            </p>
          )}
          <p className="text-muted-foreground mt-1.5 min-h-5 text-sm">
            {points.length > 1 && (
              <>
                {Math.abs(change) < 0.005 ? (
                  "No change"
                ) : (
                  <>
                    <Money value={change} currency={currency} signed className="font-medium" />
                    {/* Coming from next to nothing, a percentage only says that it was next to nothing. */}
                    {first != null &&
                      first > 0 &&
                      change / first < 10 &&
                      ` (${formatPercent(change / first)})`}
                  </>
                )}{" "}
                over the {period === "YTD" ? "year to date" : periodPastLabel(period)}
              </>
            )}
          </p>
        </div>
        <Segmented
          label="Period"
          value={period}
          onChange={setPeriod}
          options={PERIODS.map((item) => ({ value: item, label: item === "ALL" ? "All" : item }))}
        />
      </div>
      <div className="mt-4">
        {points.length > 1 ? (
          <LineChart points={points} currency={currency} label={`History of ${caption}`} />
        ) : isLoading ? (
          <Skeleton className="h-[220px]" />
        ) : (
          <p className="text-muted-foreground flex h-[220px] items-center justify-center rounded-lg border border-dashed px-6 text-center text-sm">
            The history builds up from today. Come back tomorrow for the first line.
          </p>
        )}
      </div>
      {children}
    </Panel>
  );
}
