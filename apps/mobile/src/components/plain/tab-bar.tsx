import * as Haptics from "expo-haptics";
import { router, useSegments } from "expo-router";
import { useState } from "react";
import { useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  FadeOutDown,
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SymbolView } from "@/components/symbol";

import { Press, Words } from "./kit";
import { EDGE, usePlain } from "./theme";

const TABS = [
  { group: "(home)", label: "Money" },
  { group: "(insights)", label: "Spending" },
  { group: "(transactions)", label: "Activity" },
] as const;

const HEIGHT = 60;
const GAP = 10;
const PAD = 5;
const RING = 6;

/** How far up the bar sits. The keypad grows out of its button, so it has to know as well. */
export function barBottom(inset: number) {
  return Math.max(inset - 6, 16);
}

/** Whether the bar is there: a page that was opened from a tab has a way back instead. */
function hasBar(segments: string[]) {
  const at = segments.findIndex((segment) => TABS.some((tab) => tab.group === segment));
  return at >= 0 && segments.length === at + 1;
}

/** Where something that floats over the app can sit without covering the bar. */
export function useFloatBottom() {
  const { bottom } = useSafeAreaInsets();
  return barBottom(bottom) + (hasBar(useSegments()) ? HEIGHT + RING + 6 : 0);
}

export const ADD_BUTTON = { size: HEIGHT, right: EDGE };

/** Three places to be and one thing to do, floating over the page. */
export function TabBar() {
  const segments: string[] = useSegments();
  const { bottom } = useSafeAreaInsets();
  const plain = usePlain();
  const at = segments.findIndex((segment) => TABS.some((tab) => tab.group === segment));
  // While something lies over the tabs, the one underneath stays open.
  const [open, setOpen] = useState("(home)");
  if (at >= 0 && segments[at] !== open) setOpen(segments[at]!);
  const { width } = useWindowDimensions();
  const index = Math.max(
    TABS.findIndex((tab) => tab.group === open),
    0,
  );
  const tabWidth = (width - EDGE * 2 - HEIGHT - GAP - PAD * 2) / TABS.length;
  const slide = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: withTiming(index * tabWidth, {
          duration: 240,
          easing: Easing.out(Easing.cubic),
        }),
      },
    ],
  }));
  // Keeps what scrolls underneath clear of the bar, which is the same grey as a lot of it.
  const ring = {
    margin: -RING,
    padding: RING,
    borderRadius: HEIGHT / 2 + RING,
    backgroundColor: plain.page,
  };
  if (at >= 0 && !hasBar(segments)) return null;
  return (
    <Animated.View
      entering={FadeInDown.duration(180)}
      exiting={FadeOutDown.duration(120)}
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: EDGE,
        right: ADD_BUTTON.right,
        bottom: barBottom(bottom),
        flexDirection: "row",
        justifyContent: "space-between",
        gap: GAP,
      }}
    >
      <View style={[ring, { flex: 1 }]}>
        <View
          style={{
            height: HEIGHT,
            padding: PAD,
            flexDirection: "row",
            borderRadius: HEIGHT / 2,
            backgroundColor: plain.soft,
          }}
        >
          <Animated.View
            style={[
              {
                position: "absolute",
                left: PAD,
                top: PAD,
                width: tabWidth,
                height: HEIGHT - PAD * 2,
                borderRadius: HEIGHT / 2 - PAD,
                backgroundColor: plain.accent,
              },
              slide,
            ]}
          />
          {TABS.map((tab) => {
            const isOpen = tab.group === open;
            return (
              <Press
                key={tab.group}
                accessibilityRole="tab"
                accessibilityState={{ selected: isOpen }}
                testID={`tab-${tab.label}`}
                style={{ flex: 1 }}
                onPress={() => {
                  if (!isOpen) void Haptics.selectionAsync();
                  router.navigate(`/(app)/${tab.group}`);
                }}
              >
                <View
                  style={{
                    height: HEIGHT - PAD * 2,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Words
                    bold
                    size={16}
                    maxFontSizeMultiplier={1.2}
                    color={isOpen ? plain.onAccent : plain.ink}
                  >
                    {tab.label}
                  </Words>
                </View>
              </Press>
            );
          })}
        </View>
      </View>
      <View style={ring}>
        <Press
          accessibilityLabel="Add a transaction"
          testID="add"
          scale={0.88}
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            router.push("/transaction/new");
          }}
        >
          <View
            style={{
              width: ADD_BUTTON.size,
              height: ADD_BUTTON.size,
              borderRadius: ADD_BUTTON.size / 2,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: plain.accent,
            }}
          >
            <SymbolView name="plus" size={26} weight="bold" tintColor={plain.onAccent} />
          </View>
        </Press>
      </View>
    </Animated.View>
  );
}
