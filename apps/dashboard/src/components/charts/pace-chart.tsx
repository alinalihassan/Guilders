import type { SpendingPace } from "@guilders/api/types";
import { useState } from "react";

import { Money, useMoneyText } from "@/components/common/money";
import { formatDay, formatMonth } from "@/lib/date-range";

import { useWidth } from "./use-width";

const HEIGHT = 112;
const TOP = 8;
const BOTTOM = 20;
const SIDE = 5;

/** Spending adding up over a month, against the month before. */
export function PaceChart({
  pace,
  month,
  until,
}: {
  pace: SpendingPace;
  /** As YYYY-MM. */
  month: string;
  /** The last day that has happened, when the month isn't over. */
  until?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const money = useMoneyText();

  const days = Math.max(pace.month.length, pace.previous.length);
  const current = pace.month.slice(0, until);
  const last = current.length - 1;
  const high = Math.max(...current, ...pace.previous, 1);
  const x = (index: number) => SIDE + (index / (days - 1)) * (width - SIDE * 2);
  const y = (value: number) => TOP + (1 - Math.max(value, 0) / high) * (HEIGHT - TOP - BOTTOM);
  const path = (values: number[]) =>
    values.map((value, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(value).toFixed(1)}`).join("");

  const previousMonth = formatMonth(previousOf(month));
  // Compared up to the same day. A shorter month before stays at its last day.
  const then = pace.previous[Math.min(last, pace.previous.length - 1)] ?? 0;
  const difference = (current[last] ?? 0) - then;
  const hasPrevious = (pace.previous.at(-1) ?? 0) > 0;
  const shown = active ?? last;
  const dayName = formatDay(`${month}-${String(shown + 1).padStart(2, "0")}`);

  const pointAt = (clientX: number, element: Element) => {
    const offset = clientX - element.getBoundingClientRect().left - SIDE;
    const index = Math.round((offset / (width - SIDE * 2)) * (days - 1));
    setActive(Math.max(0, Math.min(last, index)));
  };

  return (
    <div className="mt-4">
      <div
        ref={ref}
        role="img"
        tabIndex={0}
        aria-label={`Spending by day. ${money(current[last] ?? 0, pace.currency)} so far, ${money(then, pace.currency)} at this point in ${previousMonth}.`}
        className="focus-visible:ring-ring relative touch-pan-y rounded-lg outline-none focus-visible:ring-2"
        style={{ height: HEIGHT }}
        onPointerMove={(event) => pointAt(event.clientX, event.currentTarget)}
        onPointerLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={(event) => {
          const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
          if (!step) return;
          event.preventDefault();
          setActive(Math.max(0, Math.min(last, shown + step)));
        }}
      >
        {width > 0 && (
          <svg width={width} height={HEIGHT} aria-hidden className="block">
            <line
              x1={0}
              x2={width}
              y1={HEIGHT - BOTTOM}
              y2={HEIGHT - BOTTOM}
              className="stroke-border"
            />
            {hasPrevious && (
              <path
                d={path(pace.previous)}
                fill="none"
                className="stroke-muted-foreground/50"
                strokeWidth="1.5"
                strokeDasharray="3 4"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            <path
              d={path(current)}
              fill="none"
              className="stroke-chart-spending"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {active != null && (
              <line
                x1={x(active)}
                x2={x(active)}
                y1={TOP}
                y2={HEIGHT - BOTTOM}
                className="stroke-muted-foreground/50"
              />
            )}
            {active != null && hasPrevious && active < pace.previous.length && (
              <circle
                cx={x(active)}
                cy={y(pace.previous[active]!)}
                r="3.5"
                className="fill-muted-foreground stroke-card"
                strokeWidth="2"
              />
            )}
            <circle
              cx={x(shown)}
              cy={y(current[shown] ?? 0)}
              r="4.5"
              className="fill-chart-spending stroke-card"
              strokeWidth="2"
            />
            {[0, Math.floor(days / 2), days - 1].map((index, i) => (
              <text
                key={index}
                x={x(index)}
                y={HEIGHT - 4}
                textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}
                className="fill-muted-foreground text-[11px] tabular-nums"
              >
                {index + 1}
              </text>
            ))}
          </svg>
        )}
      </div>
      <p className="text-muted-foreground mt-2 min-h-5 text-sm" aria-live="off">
        {active != null ? (
          <>
            <Money
              value={current[active] ?? 0}
              currency={pace.currency}
              cents="auto"
              className="text-foreground font-medium"
            />{" "}
            by {dayName}
            {hasPrevious && (
              <>
                ,{" "}
                <Money
                  value={pace.previous[Math.min(active, pace.previous.length - 1)]!}
                  currency={pace.currency}
                  cents="auto"
                />{" "}
                in {previousMonth}
              </>
            )}
          </>
        ) : hasPrevious ? (
          <>
            {Math.abs(difference) < 1 ? (
              "The same"
            ) : (
              <>
                <Money
                  value={Math.abs(difference)}
                  currency={pace.currency}
                  cents="auto"
                  className="text-foreground font-medium"
                />{" "}
                {difference > 0 ? "more" : "less"}
              </>
            )}{" "}
            than {until ? `at this point in ${previousMonth}` : `in ${previousMonth}`}
          </>
        ) : null}
      </p>
    </div>
  );
}

function previousOf(month: string): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, "0")}`;
}
