import * as Haptics from "expo-haptics";
import type { ReactNode } from "react";
import { Platform, Text, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  ZoomIn,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SymbolView } from "@/components/symbol";
import type { AppSymbol } from "@/lib/icons";

import { Pill, Press, Words } from "./kit";
import { barBottom } from "./tab-bar";
import { BOLD, EDGE, fitSize, TIGHT, usePlain } from "./theme";

const KEYS = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
  [".", "0", "back"],
];

/** The colour of the text, let through by the page behind it. */
export function faint(color: string, opacity: number) {
  return (
    color +
    Math.round(opacity * 255)
      .toString(16)
      .padStart(2, "0")
  );
}

/** What an amount becomes with one more key, or null when that key makes no sense. */
function typed(amount: string, key: string): string | null {
  if (key === "back") return amount.slice(0, -1);
  if (key === ".") return amount.includes(".") ? null : `${amount || "0"}.`;
  const next = amount === "0" ? key : amount + key;
  return /^\d{1,7}(\.\d{0,2})?$/.test(next) ? next : null;
}

/** "1234.5" as it is read: "1,234.5". */
function grouped(amount: string) {
  const [whole = "", cents] = amount.split(".");
  const thousands = (whole || "0").replace(/\B(?=(\d{3})+$)/g, ",");
  return cents == null ? thousands : `${thousands}.${cents}`;
}

/** An amount as large as the page allows, the keys for it, and what to do with it. */
export function Keypad({
  symbol,
  amount,
  suggested = false,
  onChange,
  actions,
  children,
}: {
  symbol: string;
  amount: string;
  /** Nobody typed this amount yet, so the first key replaces it. */
  suggested?: boolean;
  onChange: (amount: string) => void;
  actions: {
    title: string;
    testID: string;
    solid?: boolean;
    /** Also works without an amount. */
    empty?: boolean;
    onPress: () => void;
  }[];
  /** What the amount is for, above it. */
  children?: ReactNode;
}) {
  const { bottom } = useSafeAreaInsets();
  const plain = usePlain();
  const { width } = useWindowDimensions();
  const shake = useSharedValue(0);
  const shaking = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));
  const refuse = () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    const step = (to: number) => withTiming(to, { duration: 50 });
    shake.set(withSequence(step(-10), step(10), step(-6), step(6), step(0)));
  };
  const press = (key: string) => {
    const next = typed(suggested && key !== "back" ? "" : amount, key);
    if (next == null) return refuse();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onChange(next);
  };
  const text = symbol + grouped(amount);
  const size = fitSize(text, width - EDGE * 2, 128);
  return (
    <View style={{ flex: 1, paddingBottom: barBottom(bottom) }}>
      {children}
      <View style={{ flex: 1, justifyContent: "center" }} accessibilityLabel={text} accessible>
        <Animated.View style={[{ flexDirection: "row", justifyContent: "center" }, shaking]}>
          {[...text].map((character, index) => (
            <Animated.View
              key={`${index}-${character}`}
              entering={amount ? ZoomIn.duration(140).easing(Easing.out(Easing.quad)) : undefined}
              // Set closer by the box, not by letter spacing, which would cut the digit off.
              style={{ marginHorizontal: (-size * TIGHT) / 2 }}
              layout={LinearTransition.duration(140)}
            >
              <Text
                allowFontScaling={false}
                style={{
                  fontFamily: BOLD,
                  fontSize: size,
                  lineHeight: Math.round(size * 1.2),
                  color: plain.onAccent,
                }}
              >
                {character}
              </Text>
            </Animated.View>
          ))}
        </Animated.View>
      </View>
      <View style={{ paddingHorizontal: EDGE }}>
        {KEYS.map((row) => (
          <View key={row[0]} style={{ flexDirection: "row" }}>
            {row.map((key) => (
              <Press
                key={key}
                testID={`key-${key}`}
                accessibilityLabel={key === "back" ? "Delete" : key === "." ? "Point" : key}
                scale={0.8}
                onPress={() => press(key)}
                onLongPress={key === "back" ? () => onChange("") : undefined}
                style={{ flex: 1 }}
              >
                <View style={{ height: 76, alignItems: "center", justifyContent: "center" }}>
                  {key === "back" ? (
                    <SymbolView
                      name="chevron.left"
                      size={Platform.OS === "android" ? 34 : 24}
                      weight="bold"
                      tintColor={plain.onAccent}
                    />
                  ) : (
                    <Words bold size={30} color={plain.onAccent} allowFontScaling={false}>
                      {key}
                    </Words>
                  )}
                </View>
              </Press>
            ))}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: EDGE, paddingTop: 16 }}>
        {actions.map((action) => (
          <Pill
            key={action.testID}
            wide
            testID={action.testID}
            title={action.title}
            color={action.solid ? plain.onAccent : faint(plain.onAccent, 0.14)}
            ink={action.solid ? plain.accent : plain.onAccent}
            onPress={() => (action.empty || Number(amount) > 0 ? action.onPress() : refuse())}
          />
        ))}
      </View>
    </View>
  );
}

/** A button at the top of a coloured page. */
export function IconButton({
  symbol,
  label,
  onPress,
}: {
  symbol: AppSymbol;
  label: string;
  onPress: () => void;
}) {
  const plain = usePlain();
  return (
    <Press accessibilityLabel={label} scale={0.85} hitSlop={8} onPress={onPress}>
      <View style={{ width: 40, height: 44, alignItems: "center", justifyContent: "center" }}>
        <SymbolView name={symbol} size={22} weight="bold" tintColor={plain.onAccent} />
      </View>
    </Press>
  );
}
