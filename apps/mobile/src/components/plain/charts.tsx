import * as Haptics from "expo-haptics";
import { useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, Keyframe } from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";

import { formatMonth, monthRange, today } from "@/lib/date-range";

import { Words } from "./kit";
import { EDGE, usePlain } from "./theme";

export type Point = { date: string; value: number };

const DOT = 9;

/** One thick line, from the edge of the page to now. Drag across it to read a day. */
export function Trend({
  points,
  height,
  onScrub,
}: {
  points: Point[];
  height: number;
  /** The day under the finger, or null when it lifts. */
  onScrub: (point: Point | null) => void;
}) {
  const { width } = useWindowDimensions();
  const plain = usePlain();
  const [active, setActive] = useState<number | null>(null);
  const last = points.length - 1;
  const values = points.map((point) => point.value);
  const low = Math.min(...values);
  const span = Math.max(...values) - low;
  const end = width - EDGE - DOT;
  const x = (index: number) => (index / last) * end;
  // A balance that never moved is a line through the middle.
  const y = (value: number) => DOT + (span ? 1 - (value - low) / span : 0.5) * (height - DOT * 2);
  const path = (from: number, to: number) =>
    points
      .slice(from, to + 1)
      .map((point, index) => `${index ? "L" : "M"}${x(from + index)},${y(point.value)}`)
      .join(" ");
  const until = active ?? last;

  const scrub = (position: number | null) => {
    const index =
      position == null ? null : Math.max(0, Math.min(last, Math.round((position / end) * last)));
    if (index === active) return;
    if (index != null) void Haptics.selectionAsync();
    setActive(index);
    onScrub(index == null ? null : points[index]!);
  };
  // Sideways only, so the page still scrolls when a swipe starts on the line.
  // oxlint-disable-next-line react/capitalized-calls -- the gesture library names its builders this way
  const pan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-6, 6])
    .failOffsetY([-12, 12])
    .onStart((event) => scrub(event.x))
    .onUpdate((event) => scrub(event.x))
    .onFinalize(() => scrub(null));

  const line = {
    // A year of days is too dense for the full weight.
    strokeWidth: points.length > 130 ? 3.5 : 5,
    strokeLinejoin: "round",
    strokeLinecap: "round",
    fill: "none",
  } as const;
  return (
    <GestureDetector gesture={pan}>
      <View style={{ height }} accessibilityRole="image" accessibilityLabel="Balance history">
        {/* Drawn from left to right when it appears. */}
        <Animated.View
          entering={new Keyframe({
            from: { width: 0 },
            to: { width, easing: Easing.inOut(Easing.cubic) },
          }).duration(700)}
          style={{ height, overflow: "hidden" }}
        >
          <Svg width={width} height={height}>
            {until < last ? <Path d={path(until, last)} stroke={plain.soft} {...line} /> : null}
            <Path d={path(0, until)} stroke={plain.accent} {...line} />
            <Circle cx={x(until)} cy={y(points[until]!.value)} r={DOT} fill={plain.accent} />
          </Svg>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

/** A year of months as twelve bars. The coloured one is the month the page is about. */
export function Months({
  months,
  selected,
  onSelect,
  height,
}: {
  months: { month: string; value: number }[];
  selected: string;
  onSelect: (month: string) => void;
  height: number;
}) {
  const plain = usePlain();
  const high = Math.max(...months.map((item) => item.value), 1);
  const room = height - 28;
  return (
    <View style={{ height, flexDirection: "row", paddingHorizontal: EDGE - 3 }}>
      {months.map((item) => {
        const isOpen = item.month === selected;
        return (
          <Pressable
            key={item.month}
            testID={`month-${item.month}`}
            accessibilityRole="button"
            accessibilityLabel={formatMonth(item.month)}
            accessibilityState={{ selected: isOpen }}
            onPress={() => {
              if (!isOpen) void Haptics.selectionAsync();
              onSelect(item.month);
            }}
            style={{ flex: 1, paddingHorizontal: 3, justifyContent: "flex-end", gap: 8 }}
          >
            <Animated.View
              style={{
                height: Math.max((Math.max(item.value, 0) / high) * room, 8),
                borderRadius: 8,
                borderCurve: "continuous",
                backgroundColor: isOpen ? plain.accent : plain.soft,
                transitionProperty: "backgroundColor",
                transitionDuration: 180,
              }}
            />
            <Words
              size={13}
              bold={isOpen}
              quiet={!isOpen}
              allowFontScaling={false}
              style={{ textAlign: "center", height: 20 }}
            >
              {formatMonth(item.month, "short").slice(0, 1)}
            </Words>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The days of a month, each as high as its bills. What is paid is grey, what is to come is not. */
export function Days({
  month,
  days,
  height,
}: {
  /** As YYYY-MM. */
  month: string;
  days: Map<number, { paid: number; coming: number }>;
  height: number;
}) {
  const plain = usePlain();
  const length = Number(monthRange(month).to.slice(8));
  const now = Number(today().slice(8));
  const high = Math.max(...[...days.values()].map((day) => day.paid + day.coming), 1);
  const room = height - 28;
  // A mortgage next to a subscription: the root keeps the small ones in sight.
  const tall = (amount: number) => Math.max(Math.sqrt(amount / high) * room, 6);
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel="Bills by day"
      style={{ height, flexDirection: "row", paddingHorizontal: EDGE - 1.5 }}
    >
      {Array.from({ length }, (_, index) => {
        const day = index + 1;
        const { paid = 0, coming = 0 } = days.get(day) ?? {};
        const labelled = day === now || ((day === 1 || day === length) && Math.abs(day - now) > 2);
        return (
          <View key={day} style={{ flex: 1, paddingHorizontal: 1.5, justifyContent: "flex-end" }}>
            <View
              style={{
                height: tall(paid + coming),
                borderRadius: 4,
                backgroundColor: coming ? plain.accent : paid ? plain.quiet : plain.soft,
                opacity: !coming && paid ? 0.5 : 1,
              }}
            />
            <View style={{ height: 28, alignItems: "center", justifyContent: "flex-end" }}>
              {labelled ? (
                <Words
                  size={13}
                  bold={day === now}
                  quiet={day !== now}
                  allowFontScaling={false}
                  // Wider than the bar it belongs to.
                  style={{ width: 24, textAlign: "center" }}
                >
                  {day}
                </Words>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}
