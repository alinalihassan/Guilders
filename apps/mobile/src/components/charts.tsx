import type { SpendingPace } from "@guilders/api/types";
import { type ReactNode, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from "react-native-svg";

import { formatMonth, today } from "@/lib/date-range";
import { chartColors, colors } from "@/theme/colors";

export type Point = { date: string; value: number };

const PAD = 6;

function scale(values: number[], height: number) {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low || Math.abs(high) || 1;
  // A flat line sits in the middle instead of on the floor.
  const min = high === low ? low - span / 2 : low - span * 0.08;
  const max = high === low ? high + span / 2 : high + span * 0.08;
  return (value: number) => PAD + (1 - (value - min) / (max - min)) * (height - PAD * 2);
}

/** A balance over time. Drag across it to read a day. */
export function LineChart({
  points,
  height = 170,
  color,
  onScrub,
}: {
  points: Point[];
  height?: number;
  /** Instead of the accent colour. */
  color?: string;
  /** The day under the finger, or null when it lifts. */
  onScrub?: (point: Point | null) => void;
}) {
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const palette = chartColors();
  const stroke = color ?? palette.line;
  const y = scale(
    points.map((point) => point.value),
    height,
  );
  const x = (index: number) => (points.length < 2 ? 0 : (index / (points.length - 1)) * width);
  const line = points.map((point, index) => `${index ? "L" : "M"}${x(index)},${y(point.value)}`);
  const area = `${line.join(" ")} L${width},${height} L0,${height} Z`;

  const scrubTo = (position: number | null) => {
    const index =
      position == null || width === 0
        ? null
        : Math.max(
            0,
            Math.min(points.length - 1, Math.round((position / width) * (points.length - 1))),
          );
    setActive(index);
    onScrub?.(index == null ? null : (points[index] ?? null));
  };
  // Sideways only, so the page still scrolls when a swipe starts on the chart.
  // oxlint-disable-next-line react/capitalized-calls -- the gesture library names its builders this way
  const pan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-8, 8])
    .failOffsetY([-12, 12])
    .onStart((event) => scrubTo(event.x))
    .onUpdate((event) => scrubTo(event.x))
    .onFinalize(() => scrubTo(null));
  const activePoint = active == null ? undefined : points[active];

  return (
    <GestureDetector gesture={pan}>
      <View
        style={{ height }}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        accessibilityRole="image"
        accessibilityLabel="Balance history"
      >
        {width > 0 && points.length > 1 ? (
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={stroke} stopOpacity={color ? 0.12 : 0.22} />
                <Stop offset="1" stopColor={stroke} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Path d={area} fill="url(#fill)" />
            <Path
              d={line.join(" ")}
              stroke={stroke}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              fill="none"
            />
            {activePoint && active != null ? (
              <>
                <Line
                  x1={x(active)}
                  x2={x(active)}
                  y1={0}
                  y2={height}
                  stroke={palette.label}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <Circle cx={x(active)} cy={y(activePoint.value)} r={5} fill={stroke} />
              </>
            ) : null}
          </Svg>
        ) : null}
      </View>
    </GestureDetector>
  );
}

/** Spending so far this month, day by day, against the month before. */
export function PaceChart({
  pace,
  month,
  height = 90,
}: {
  pace: SpendingPace;
  /** As YYYY-MM. */
  month: string;
  height?: number;
}) {
  // The line ends at the last day that has happened, when the month isn't over.
  const current = today().startsWith(month)
    ? pace.month.slice(0, Number(today().slice(8)))
    : pace.month;
  const [width, setWidth] = useState(0);
  const palette = chartColors();
  const days = Math.max(pace.month.length, pace.previous.length, 2);
  const y = scale([0, ...current, ...pace.previous], height);
  const x = (index: number) => 5 + (index / (days - 1)) * (width - 10);
  const path = (values: number[]) =>
    values.map((value, index) => `${index ? "L" : "M"}${x(index)},${y(value)}`).join(" ");
  const last = current.length - 1;
  return (
    <View style={{ height }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          <Path
            d={path(pace.previous)}
            stroke={palette.label}
            strokeWidth={1.5}
            strokeDasharray="4 4"
            fill="none"
          />
          <Path
            d={path(current)}
            stroke={palette.line}
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            fill="none"
          />
          {last >= 0 ? (
            <Circle
              cx={x(last)}
              cy={y(current[last]!)}
              r={4.5}
              fill={palette.line}
              stroke={palette.surface}
              strokeWidth={2}
            />
          ) : null}
        </Svg>
      ) : null}
    </View>
  );
}

/** The shape of a balance over time, small enough for a row. */
export function Sparkline({
  values,
  color,
  width = 56,
  height = 26,
}: {
  values: number[];
  color: string;
  width?: number;
  height?: number;
}) {
  if (values.length < 2) return <View style={{ width, height }} />;
  const y = scale(values, height);
  const line = values
    .map(
      (value, index) => `${index ? "L" : "M"}${(index / (values.length - 1)) * width},${y(value)}`,
    )
    .join(" ");
  return (
    <Svg width={width} height={height}>
      <Path
        d={line}
        stroke={color}
        strokeWidth={1.75}
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}

/** How much of a budget is used, around whatever stands for it. */
export function Ring({
  ratio,
  color,
  size = 56,
  children,
}: {
  /** From 0 to 1. More than 1 closes it. */
  ratio: number;
  color?: string;
  size?: number;
  children?: ReactNode;
}) {
  const palette = chartColors();
  const width = 5;
  const radius = (size - width) / 2;
  const around = 2 * Math.PI * radius;
  const used = Math.max(0, Math.min(1, ratio));
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={palette.grid}
          strokeWidth={width}
          fill="none"
        />
        {used > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={color ?? palette.line}
            strokeWidth={width}
            strokeLinecap="round"
            strokeDasharray={`${used * around} ${around}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            fill="none"
          />
        ) : null}
      </Svg>
      {children}
    </View>
  );
}

type MonthFigures = { month: string; income: number; spending: number };

/** Income next to spending for each month. Tap a month to look at it. */
export function CashFlowChart({
  months,
  selected,
  onSelect,
  height = 150,
}: {
  months: MonthFigures[];
  selected?: string;
  onSelect?: (month: string) => void;
  height?: number;
}) {
  const palette = chartColors();
  const largest = Math.max(1, ...months.flatMap((item) => [item.income, item.spending]));
  const bar = (value: number, color: string) => (
    <View
      style={{
        flex: 1,
        maxWidth: 12,
        height: Math.max(value > 0 ? 3 : 0, (value / largest) * height),
        borderRadius: 3,
        backgroundColor: color,
      }}
    />
  );
  return (
    <View style={{ flexDirection: "row", gap: 2 }}>
      {months.map((item) => {
        const isSelected = item.month === selected;
        return (
          <Pressable
            key={item.month}
            accessibilityRole="button"
            accessibilityLabel={formatMonth(item.month)}
            accessibilityState={{ selected: isSelected }}
            onPress={() => onSelect?.(item.month)}
            style={{
              flex: 1,
              alignItems: "center",
              gap: 6,
              paddingVertical: 6,
              borderRadius: 8,
              backgroundColor: isSelected ? colors.fill : "transparent",
            }}
          >
            <View
              style={{
                height,
                flexDirection: "row",
                alignItems: "flex-end",
                justifyContent: "center",
                gap: 2,
                alignSelf: "stretch",
                paddingHorizontal: 2,
              }}
            >
              {bar(item.income, palette.income)}
              {bar(item.spending, palette.spending)}
            </View>
            <Text
              style={{
                fontSize: 11,
                fontWeight: isSelected ? "700" : "400",
                color: isSelected ? colors.label : colors.secondaryLabel,
              }}
            >
              {formatMonth(item.month, "short").slice(0, 1)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** What a total is made of: one bar, with a piece for each part. */
export function ShareBar({
  parts,
}: {
  parts: { key: string | number; value: number; color: string }[];
}) {
  const total = parts.reduce((sum, part) => sum + part.value, 0) || 1;
  return (
    <View style={{ flexDirection: "row", gap: parts.length > 6 ? 2 : 3, height: 10 }}>
      {parts.map((part) => (
        <View
          key={part.key}
          style={{
            // The smallest can still be seen. Not a minWidth, which takes its room from every part
            // and makes the largest look smaller than it is.
            flexGrow: Math.max(part.value / total, 0.015),
            borderRadius: 5,
            backgroundColor: part.color,
          }}
        />
      ))}
    </View>
  );
}

/** How much of something is used: a budget, or a category's share of spending. */
export function Bar({
  ratio,
  color,
  marker,
}: {
  /** From 0 to 1. More than 1 fills it. */
  ratio: number;
  color?: string;
  /** A tick at this point, from 0 to 1: how far the month is. */
  marker?: number;
}) {
  return (
    <View style={{ height: 6, justifyContent: "center" }}>
      <View
        style={{ height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: colors.fill }}
      >
        <View
          style={{
            width: `${Math.max(0, Math.min(1, ratio)) * 100}%`,
            height: 6,
            borderRadius: 3,
            backgroundColor: color ?? (colors.accent as string),
          }}
        />
      </View>
      {marker != null && marker > 0 && marker < 1 ? (
        <View
          style={{
            position: "absolute",
            left: `${marker * 100}%`,
            width: 2,
            height: 10,
            borderRadius: 1,
            backgroundColor: colors.secondaryLabel,
          }}
        />
      ) : null}
    </View>
  );
}
