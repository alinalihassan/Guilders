import type { Account, Performance } from "@guilders/api/types";
import { type ReactNode, useState } from "react";

import { LineChart } from "@/components/charts/line-chart";
import { Money } from "@/components/common/money";
import { Panel } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMonthSpan } from "@/lib/date-range";
import { formatPercent } from "@/lib/money";
import { usePerformance } from "@/lib/queries/useInvestments";
import { cn } from "@/lib/utils";

import { AccountIcon } from "./account-icon";
import { Change } from "./symbol-field";
import { isInvestment } from "./trades";

const SHOWN_AT_FIRST = 6;

type Position = Performance["positions"][number];

/** What it made so far, once there is more to say than the price going up or down. */
export function EarningsPanel({ account }: { account: Account }) {
  const { data, isLoading } = usePerformance(account.id, isInvestment(account));
  // A connected portfolio nearly always has these, so what comes below doesn't have to move later.
  if (isLoading && account.subtype === "brokerage" && account.institution_connection_id) {
    return <Skeleton className="h-[433px] rounded-xl" />;
  }
  if (!data || (!data.trades && !Number(data.dividends))) return null;
  const { currency } = data;
  const fees = Number(data.fees);

  const parts: { label: string; value: ReactNode }[] = [
    { label: "Still invested", amount: data.unrealized_gain },
    { label: "From sales", amount: data.realized_gain },
    { label: "Dividends", amount: data.dividends },
  ]
    .filter((part) => Number(part.amount))
    .map(({ label, amount }) => ({
      label,
      value: <Money value={Number(amount)} currency={currency} signed />,
    }));
  if (data.annual_return != null) {
    const sign = data.annual_return < 0 ? "−" : "+";
    parts.push({ label: "Per year", value: sign + formatPercent(data.annual_return) });
  }
  if (fees > 0) {
    parts.push({
      label: "Costs, already taken off",
      value: <Money value={fees} currency={currency} />,
    });
  }
  const hasLine = data.earned.some((point) => point.value !== data.earned[0]!.value);

  return (
    <Panel title="Earned so far">
      <p className="text-3xl font-semibold tracking-tight">
        <Money value={Number(data.total_gain)} currency={currency} signed smallCents />
      </p>
      {hasLine && (
        <div className="mt-4">
          {Number(data.unrealized_gain) !== 0 && (
            <p className="text-muted-foreground mb-2 text-xs">From sales and dividends, by day</p>
          )}
          <LineChart
            points={data.earned}
            currency={currency}
            label="Earned from sales and dividends"
          />
        </div>
      )}
      {parts.length > 1 && (
        <dl className="mt-4 grid grid-cols-2 gap-4 border-t pt-4 sm:flex sm:flex-wrap sm:gap-x-10">
          {parts.map((part) => (
            <div key={part.label}>
              <dt className="text-muted-foreground text-xs">{part.label}</dt>
              <dd className="mt-0.5 font-medium tabular-nums">{part.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  );
}

/** What is gone from a portfolio, and how each of them turned out. */
export function SoldPanel({
  account,
  selected,
  onSelect,
}: {
  account: Account;
  /** The symbol whose trades are shown below. */
  selected: string | null;
  onSelect: (symbol: string | null) => void;
}) {
  const { data } = usePerformance(account.id, isInvestment(account));
  const [showsAll, setShowsAll] = useState(false);
  const sold = (data?.positions ?? [])
    .filter((item) => item.account_id == null)
    .toSorted((a, b) => Number(b.realized_gain) - Number(a.realized_gain));
  if (!data || !sold.length || account.subtype !== "brokerage") return null;
  const most = Math.max(...sold.map((item) => Math.abs(Number(item.realized_gain))), 0.01);
  const won = sold.filter((item) => Number(item.realized_gain) > 0).length;

  return (
    <Panel
      title="Sold completely"
      action={
        <span className="text-muted-foreground text-sm">
          {won} of {sold.length} made money
        </span>
      }
    >
      <ul className="-my-1">
        {sold.slice(0, showsAll ? undefined : SHOWN_AT_FIRST).map((item) => (
          <SoldRow
            key={item.symbol}
            item={item}
            currency={data.currency}
            most={most}
            isSelected={item.symbol === selected}
            onSelect={() => onSelect(item.symbol === selected ? null : item.symbol)}
          />
        ))}
      </ul>
      {sold.length > SHOWN_AT_FIRST && (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground mt-2 -ml-3"
          onClick={() => setShowsAll(!showsAll)}
        >
          {showsAll ? "Show fewer" : `Show all ${sold.length}`}
        </Button>
      )}
    </Panel>
  );
}

function SoldRow({
  item,
  currency,
  most,
  isSelected,
  onSelect,
}: {
  item: Position;
  currency: string;
  /** The largest gain or loss in the list, which fills half of the bar. */
  most: number;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const gain = Number(item.realized_gain);
  const bought = Number(item.bought);
  const width = `${(Math.abs(gain) / most) * 50}%`;
  return (
    <li>
      <button
        type="button"
        aria-pressed={isSelected}
        onClick={onSelect}
        className={cn(
          "hover:bg-muted focus-visible:ring-ring -mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left text-sm transition-colors outline-none focus-visible:ring-2",
          isSelected && "bg-muted",
        )}
      >
        <AccountIcon account={{ ...item, subtype: "stock" }} className="size-9" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{item.name}</span>
          <span className="text-muted-foreground block truncate text-xs">
            {formatMonthSpan(item.first_trade, item.last_trade)}
            <span className="max-sm:hidden">
              {" "}
              · {item.trades} {item.trades === 1 ? "trade" : "trades"}
            </span>
          </span>
        </span>
        <span aria-hidden className="bg-muted relative hidden h-1.5 w-36 rounded-full md:block">
          <span
            className={cn(
              "absolute inset-y-0",
              gain < 0 ? "bg-destructive/70 rounded-l-full" : "bg-positive/70 rounded-r-full",
            )}
            style={gain < 0 ? { right: "50%", width } : { left: "50%", width }}
          />
          <span className="bg-muted-foreground/40 absolute -inset-y-0.5 left-1/2 w-px" />
        </span>
        <span className="w-24 text-right">
          <Money value={gain} currency={currency} signed className="block font-medium" />
          {bought > 0 && <Change value={gain / bought} className="block text-xs" />}
        </span>
      </button>
    </li>
  );
}
