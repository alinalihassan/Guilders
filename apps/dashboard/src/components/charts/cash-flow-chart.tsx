import type { CashFlow } from "@guilders/api/types";
import { useState } from "react";

import { Money, useMoneyText } from "@/components/common/money";
import { formatMonth, today } from "@/lib/date-range";
import { cn } from "@/lib/utils";

import { niceTicks } from "./scale";
import { useWidth } from "./use-width";

const HEIGHT = 240;
const TOP = 10;
const AXIS = 52;

/** Money in and money out, month by month, with what was left over underneath. */
export function CashFlowChart({
  months,
  currency,
  onSelect,
}: {
  months: CashFlow["months"];
  currency: string;
  onSelect: (month: string) => void;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<string | null>(null);
  const money = useMoneyText();

  // Refunds can outweigh spending in a quiet month; a bar can't go below zero.
  const top = Math.max(1, ...months.flatMap((item) => [item.income, item.spending]));
  const ticks = niceTicks(0, top, 4);
  const max = ticks.at(-1)!;
  const height = (value: number) => (Math.max(0, value) / max) * (HEIGHT - TOP);
  const slot = (width - AXIS) / months.length;
  const bar = Math.max(2, Math.min(22, slot * 0.3));
  const labelEvery = Math.max(1, Math.ceil(38 / Math.max(slot, 1)));
  const showBalance = slot >= 58;
  const current = months.findIndex((item) => item.month === active);

  return (
    <div>
      <div ref={ref} className="relative" style={{ height: HEIGHT + 1 }}>
        {width > 0 && (
          <svg width={width} height={HEIGHT + 1} aria-hidden className="block overflow-visible">
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={AXIS}
                  x2={width}
                  y1={HEIGHT - height(tick) + 0.5}
                  y2={HEIGHT - height(tick) + 0.5}
                  className={tick === 0 ? "stroke-input" : "stroke-border"}
                />
                <text
                  x={AXIS - 10}
                  y={HEIGHT - height(tick)}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-muted-foreground text-[11px] tabular-nums"
                >
                  {money(tick, currency, { compact: true })}
                </text>
              </g>
            ))}
          </svg>
        )}
        <div className="absolute inset-0 flex" style={{ left: AXIS }}>
          {months.map((item) => (
            <button
              key={item.month}
              type="button"
              aria-label={`${formatMonth(item.month)}: ${money(item.income, currency)} in, ${money(item.spending, currency)} out. Show this month.`}
              className={cn(
                "focus-visible:ring-ring flex min-w-0 flex-1 cursor-pointer items-end justify-center gap-0.5 rounded-t-md outline-none focus-visible:ring-2",
                active === item.month && "bg-muted/70",
              )}
              onPointerEnter={() => setActive(item.month)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(item.month)}
              onBlur={() => setActive(null)}
              onClick={() => onSelect(item.month)}
            >
              <span
                className="bg-chart-income rounded-t-[4px]"
                style={{ width: bar, height: height(item.income) }}
              />
              <span
                className="bg-chart-spending rounded-t-[4px]"
                style={{ width: bar, height: height(item.spending) }}
              />
            </button>
          ))}
        </div>
        {current >= 0 && (
          <div
            className="bg-popover pointer-events-none absolute top-0 z-10 w-44 -translate-x-1/2 rounded-lg border p-3 text-sm shadow-md"
            style={{ left: Math.max(92, Math.min(width - 92, AXIS + slot * (current + 0.5))) }}
          >
            <p className="mb-1.5 font-medium">
              {formatMonth(months[current]!.month)}
              {today().startsWith(months[current]!.month) && " so far"}
            </p>
            <Row label="In" color="bg-chart-income">
              <Money value={months[current]!.income} currency={currency} cents={false} />
            </Row>
            <Row label="Out" color="bg-chart-spending">
              <Money value={months[current]!.spending} currency={currency} cents={false} />
            </Row>
            <Row label="Left over">
              <Money
                value={months[current]!.income - months[current]!.spending}
                currency={currency}
                cents={false}
              />
            </Row>
          </div>
        )}
      </div>
      <div className="flex" style={{ paddingLeft: AXIS }}>
        {months.map((item, index) => (
          <div key={item.month} className="min-w-0 flex-1 pt-2 text-center">
            <div className="text-muted-foreground text-xs whitespace-nowrap">
              {index % labelEvery === 0 ? formatMonth(item.month, "short") : "\u00a0"}
            </div>
            {showBalance && (
              <Money
                value={item.income - item.spending}
                currency={currency}
                cents={false}
                signed
                className="mt-2 block text-xs"
              />
            )}
          </div>
        ))}
      </div>
      <div className="text-muted-foreground mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs">
        <Legend color="bg-chart-income">Money in</Legend>
        <Legend color="bg-chart-spending">Money out</Legend>
        {showBalance && <span>The numbers under each month are what was left over.</span>}
      </div>
    </div>
  );
}

function Row({
  label,
  color,
  children,
}: {
  label: string;
  color?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 py-0.5">
      <span className={cn("size-2 rounded-full", color)} />
      <span className="text-muted-foreground flex-1">{label}</span>
      {children}
    </div>
  );
}

function Legend({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("size-2 rounded-full", color)} />
      {children}
    </span>
  );
}
