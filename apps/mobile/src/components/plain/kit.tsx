import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { createElement, type ReactNode, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  type TextProps,
  useWindowDimensions,
  View,
  Platform,
} from "react-native";
import Animated, { useAnimatedStyle, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useMoneyText } from "@/components/money";
import { SymbolView } from "@/components/symbol";
import { useRefresh } from "@/hooks/use-refresh";
import { categoryIcon } from "@/lib/category-icons";
import type { AppSymbol } from "@/lib/icons";
import { setPref, usePref } from "@/stores/prefs";

import { BAR_ROOM, BOLD, EDGE, fitSize, MEDIUM, TIGHT, usePlain } from "./theme";

/** Text in the app's own face. `quiet` is for what comes second. */
export function Words({
  size = 17,
  bold = false,
  quiet = false,
  color,
  style,
  ...rest
}: TextProps & { size?: number; bold?: boolean; quiet?: boolean; color?: string }) {
  const plain = usePlain();
  return (
    <Text
      {...rest}
      style={[
        {
          fontFamily: bold ? BOLD : MEDIUM,
          fontSize: size,
          lineHeight: Math.round(size * 1.25),
          letterSpacing: size >= 30 ? -size * 0.03 : size >= 20 ? -0.2 : 0,
          color: color ?? (quiet ? plain.quiet : plain.ink),
        },
        style,
      ]}
    />
  );
}

/** The one thing a page is about. It takes the same place on every page. */
export function Headline({ children, color }: { children: string; color?: string }) {
  const { width } = useWindowDimensions();
  const plain = usePlain();
  const size = fitSize(children, width - EDGE * 2);
  return (
    // As tall as the largest size, so nothing under it moves when the figure gets longer.
    <View style={{ height: 96, justifyContent: "flex-end", paddingHorizontal: EDGE }}>
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        // The figure is already as large as the page allows.
        allowFontScaling={false}
        style={{
          fontFamily: BOLD,
          fontSize: size,
          lineHeight: Math.round(size * 1.1),
          letterSpacing: -size * TIGHT,
          // Digits have some air before them, which shows at this size.
          marginLeft: -size * 0.035,
          color: color ?? plain.ink,
        }}
      >
        {children}
      </Text>
    </View>
  );
}

/** Gives way under the finger. */
export function Press({
  children,
  style,
  scale = 0.96,
  ...rest
}: React.ComponentProps<typeof Pressable> & { children: ReactNode; scale?: number }) {
  const [down, setDown] = useState(false);
  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: withSpring(down ? scale : 1, { damping: 16, stiffness: 380 }) }],
  }));
  return (
    <Animated.View style={[animated, style as object]}>
      <Pressable
        accessibilityRole="button"
        {...rest}
        onPressIn={() => setDown(true)}
        onPressOut={() => setDown(false)}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

/** A wide, round button. Solid for the one thing to do, soft for the rest. */
export function Pill({
  title,
  onPress,
  solid = false,
  color,
  ink,
  wide = false,
  testID,
}: {
  title: string;
  onPress: () => void;
  solid?: boolean;
  color?: string;
  ink?: string;
  /** Shares a row evenly with its neighbours. */
  wide?: boolean;
  testID?: string;
}) {
  const plain = usePlain();
  return (
    <Press onPress={onPress} testID={testID} style={wide ? { flex: 1 } : undefined}>
      <View
        style={{
          height: 56,
          borderRadius: 28,
          paddingHorizontal: 22,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: color ?? (solid ? plain.accent : plain.soft),
        }}
      >
        <Words bold numberOfLines={1} color={ink ?? (solid ? plain.onAccent : plain.ink)}>
          {title}
        </Words>
      </View>
    </Press>
  );
}

export function TopIcon({
  symbol,
  label,
  onPress,
  disabled = false,
  testID,
}: {
  symbol: AppSymbol;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const plain = usePlain();
  return (
    <Press
      accessibilityLabel={label}
      testID={testID}
      hitSlop={10}
      scale={0.85}
      disabled={disabled}
      onPress={onPress}
    >
      <View
        style={{
          width: 32,
          height: 44,
          alignItems: "center",
          justifyContent: "center",
          opacity: disabled ? 0.3 : 1,
        }}
      >
        <SymbolView
          name={symbol}
          // Android's arrows fill less of their box.
          size={Platform.OS === "android" && symbol.startsWith("chevron") ? 32 : 22}
          weight="semibold"
          tintColor={plain.ink}
        />
      </View>
    </Press>
  );
}

/** What every page starts with: room for the status bar, and the same two icons. */
export function Top() {
  const { top } = useSafeAreaInsets();
  const hidden = usePref("amountsHidden");
  return (
    <View
      style={{
        paddingTop: top,
        paddingHorizontal: EDGE - 5,
        flexDirection: "row",
        justifyContent: "flex-end",
        gap: 12,
      }}
    >
      <TopIcon
        symbol={hidden ? "eye.slash" : "eye"}
        label={hidden ? "Show amounts" : "Hide amounts"}
        onPress={() => {
          void Haptics.selectionAsync();
          setPref("amountsHidden", !hidden);
        }}
      />
      <TopIcon symbol="gearshape" label="Settings" onPress={() => router.push("/settings")} />
    </View>
  );
}

/** The same row on a page that was opened from another: the way back, and what it can do. */
export function BackTop({ children }: { children?: ReactNode }) {
  const { top } = useSafeAreaInsets();
  return (
    <View
      style={{
        paddingTop: top,
        paddingHorizontal: EDGE - 5,
        flexDirection: "row",
        justifyContent: "space-between",
      }}
    >
      <View style={{ marginLeft: -6 }}>
        <TopIcon symbol="chevron.left" label="Back" testID="back" onPress={() => router.back()} />
      </View>
      <View style={{ flexDirection: "row", gap: 12 }}>{children}</View>
    </View>
  );
}

/** Keeps what scrolls away from under the clock. */
export function StatusCover() {
  const { top } = useSafeAreaInsets();
  const plain = usePlain();
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        height: top,
        backgroundColor: plain.page,
      }}
    />
  );
}

export function Page({
  top: bar,
  children,
}: {
  /** In place of the row the three main pages start with. */
  top?: ReactNode;
  children: ReactNode;
}) {
  const plain = usePlain();
  const { top, bottom } = useSafeAreaInsets();
  const refresh = useRefresh();
  return (
    <View style={{ flex: 1, backgroundColor: plain.page }}>
      {/* The way back stays in reach. */}
      {bar}
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: bar ? bottom + 32 : BAR_ROOM, flexGrow: 1 }}
        refreshControl={<RefreshControl {...refresh} progressViewOffset={bar ? 0 : top} />}
      >
        {bar ? null : <Top />}
        {children}
      </ScrollView>
      {bar ? null : <StatusCover />}
    </View>
  );
}

/** A category's icon without its colour: a page full of them would be a paint box. */
export function CategoryMark({ icon, size = 40 }: { icon?: string | null; size?: number }) {
  const plain = usePlain();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: plain.soft,
      }}
    >
      {createElement(categoryIcon(icon), { size: size * 0.48, color: plain.ink, strokeWidth: 2.2 })}
    </View>
  );
}

/** What a figure is of, in one line right under it: the first part in ink, the rest in grey. */
export function Under({
  first,
  rest,
  children,
}: {
  first?: string | null;
  /** Never cut off: the first part gives way. */
  rest?: string | null;
  /** Buttons at the end of the line. */
  children?: ReactNode;
}) {
  return (
    <View
      style={{
        paddingHorizontal: EDGE,
        height: 28,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
      }}
    >
      {first ? (
        <Words bold size={20} numberOfLines={1} style={{ flexShrink: 1 }}>
          {first}
        </Words>
      ) : null}
      {rest ? (
        <Words bold quiet size={20} numberOfLines={1}>
          {rest}
        </Words>
      ) : null}
      {children ? (
        <View style={{ flexDirection: "row", gap: 12, marginLeft: "auto", marginRight: -5 }}>
          {children}
        </View>
      ) : null}
    </View>
  );
}

export function Heading({ children }: { children: string }) {
  return (
    <Words bold size={20} style={{ paddingHorizontal: EDGE, paddingTop: 28, paddingBottom: 6 }}>
      {children}
    </Words>
  );
}

/** One fact on a line: what it is on the left, what it comes to on the right. */
export function Fact({
  label,
  note,
  noteColor,
  amount,
  currency,
  cents = false,
  sign = false,
  size = 24,
  leading,
  trailing,
  onPress,
  testID,
  expanded,
}: {
  label: string;
  note?: string | null;
  noteColor?: string;
  amount: number | string;
  currency: string;
  cents?: boolean;
  sign?: boolean;
  size?: number;
  leading?: ReactNode;
  /** Right after the label. */
  trailing?: ReactNode;
  onPress?: () => void;
  testID?: string;
  expanded?: boolean;
}) {
  const moneyText = useMoneyText();
  return (
    <Press
      testID={testID}
      scale={0.98}
      disabled={!onPress}
      onPress={onPress}
      accessibilityState={expanded == null ? undefined : { expanded }}
    >
      <View
        style={{
          minHeight: size >= 24 ? 56 : 60,
          paddingHorizontal: EDGE,
          flexDirection: "row",
          alignItems: "center",
          gap: 14,
        }}
      >
        {leading}
        <View style={{ flex: 1, gap: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Words bold size={size} numberOfLines={1} style={{ flexShrink: 1 }}>
              {label}
            </Words>
            {trailing}
          </View>
          {note ? (
            <Words size={15} quiet color={noteColor} numberOfLines={1}>
              {note}
            </Words>
          ) : null}
        </View>
        <Words bold size={size} numberOfLines={1}>
          {moneyText(Number(amount), currency, { cents, sign })}
        </Words>
      </View>
    </Press>
  );
}
