import { useId, useState } from "react";

import { useMoneyText } from "@/components/common/money";
import { formatDay } from "@/lib/date-range";

import { niceTicks } from "./scale";
import { useWidth } from "./use-width";

export type Point = { date: string; value: number };

const HEIGHT = 220;
const TOP = 12;
const BOTTOM = 24;
const AXIS = 52;

export function LineChart({
  points,
  currency,
  label,
}: {
  points: Point[];
  currency: string;
  /** What the line shows, for screen readers. */
  label: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const gradient = useId();
  const money = useMoneyText();

  const values = points.map((point) => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  // A flat line still needs some room above and below it.
  const room = high === low ? Math.max(Math.abs(high) * 0.1, 1) : (high - low) * 0.08;
  // Don't go below zero for a line that never does.
  const ticks = niceTicks(low >= 0 ? Math.max(0, low - room) : low - room, high + room, 3);
  const min = ticks[0]!;
  const max = ticks.at(-1)!;

  const plot = Math.max(width - AXIS, 1);
  const x = (index: number) =>
    AXIS + (points.length > 1 ? (index / (points.length - 1)) * (plot - 6) : plot / 2);
  const y = (value: number) => TOP + (1 - (value - min) / (max - min)) * (HEIGHT - TOP - BOTTOM);
  const line = points.map((point, i) => `${i ? "L" : "M"}${x(i)},${y(point.value)}`).join("");
  const labelCount = Math.max(2, Math.min(6, Math.floor(plot / 110), points.length));
  const labelled = Array.from({ length: labelCount }, (_, i) =>
    Math.round((i * (points.length - 1)) / (labelCount - 1)),
  );
  const current = active != null ? points[active] : undefined;

  const pointAt = (clientX: number, element: Element) => {
    const offset = clientX - element.getBoundingClientRect().left - AXIS;
    const index = Math.round((offset / (plot - 6)) * (points.length - 1));
    setActive(Math.max(0, Math.min(points.length - 1, index)));
  };

  return (
    <div
      ref={ref}
      className="focus-visible:ring-ring relative w-full touch-pan-y outline-none focus-visible:rounded-lg focus-visible:ring-2"
      style={{ height: HEIGHT }}
      role="img"
      tabIndex={0}
      aria-label={`${label}. From ${money(values[0] ?? 0, currency)} to ${money(values.at(-1) ?? 0, currency)}.`}
      onPointerMove={(event) => pointAt(event.clientX, event.currentTarget)}
      onPointerLeave={() => setActive(null)}
      onBlur={() => setActive(null)}
      onKeyDown={(event) => {
        const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        setActive((index) =>
          Math.max(0, Math.min(points.length - 1, (index ?? points.length - 1) + step)),
        );
      }}
    >
      {width > 0 && points.length > 0 && (
        <svg width={width} height={HEIGHT} aria-hidden className="block">
          <defs>
            <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--chart-income))" stopOpacity="0.14" />
              <stop offset="100%" stopColor="hsl(var(--chart-income))" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={AXIS}
                x2={width}
                y1={y(tick)}
                y2={y(tick)}
                className={tick === 0 ? "stroke-input" : "stroke-border"}
              />
              <text
                x={AXIS - 10}
                y={y(tick)}
                dy="0.32em"
                textAnchor="end"
                className="fill-muted-foreground text-[11px] tabular-nums"
              >
                {money(tick, currency, { compact: true })}
              </text>
            </g>
          ))}
          {points.length > 1 && (
            <path
              d={`${line}L${x(points.length - 1)},${HEIGHT - BOTTOM}L${x(0)},${HEIGHT - BOTTOM}Z`}
              fill={`url(#${gradient})`}
            />
          )}
          <path
            d={line}
            fill="none"
            className="stroke-chart-income"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {labelled.map((index, i) => (
            <text
              key={index}
              x={x(index)}
              y={HEIGHT - 4}
              textAnchor={i === 0 ? "start" : i === labelled.length - 1 ? "end" : "middle"}
              className="fill-muted-foreground text-[11px]"
            >
              {formatDay(points[index]!.date)}
            </text>
          ))}
          {current && (
            <g>
              <line
                x1={x(active!)}
                x2={x(active!)}
                y1={TOP}
                y2={HEIGHT - BOTTOM}
                className="stroke-muted-foreground/50"
              />
              <circle
                cx={x(active!)}
                cy={y(current.value)}
                r="5"
                className="fill-chart-income stroke-card"
                strokeWidth="2"
              />
            </g>
          )}
        </svg>
      )}
      {current && (
        <div
          className="bg-popover pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border px-3 py-1.5 text-center shadow-md"
          style={{ left: Math.max(70, Math.min(width - 70, x(active!))) }}
        >
          <div className="text-muted-foreground text-xs whitespace-nowrap">
            {formatDay(current.date, { year: true })}
          </div>
          <div className="text-sm font-medium tabular-nums">{money(current.value, currency)}</div>
        </div>
      )}
    </div>
  );
}

export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return <svg className={className} aria-hidden />;
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  if (!span) {
    return (
      <svg className={className} aria-hidden>
        <line
          x1="0"
          x2="100%"
          y1="50%"
          y2="50%"
          className="stroke-border"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeDasharray="1 5"
        />
      </svg>
    );
  }
  const path = values
    .map((value, i) => {
      const px = (i / (values.length - 1)) * 100;
      return `${i ? "L" : "M"}${px.toFixed(1)},${(22 - ((value - min) / span) * 20).toFixed(1)}`;
    })
    .join("");
  return (
    <svg viewBox="0 0 100 24" preserveAspectRatio="none" className={className} aria-hidden>
      <path
        d={path}
        fill="none"
        className="stroke-muted-foreground/70"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
    </svg>
  );
}
