import { Pressable, Text, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { toast, useToast } from "@/lib/toast";

/** The short line at the bottom that says what just happened, with a way to take it back. */
export function Toaster() {
  const shown = useToast();
  const { bottom } = useSafeAreaInsets();
  if (!shown) return null;
  return (
    <Animated.View
      key={shown.id}
      entering={FadeInDown.duration(180)}
      exiting={FadeOutDown.duration(180)}
      pointerEvents="box-none"
      style={{ position: "absolute", left: 16, right: 16, bottom: bottom + 64 }}
    >
      <View
        accessibilityRole="alert"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          minHeight: 48,
          paddingHorizontal: 16,
          paddingVertical: 10,
          borderRadius: 14,
          borderCurve: "continuous",
          backgroundColor: "#2c2c2e",
          boxShadow: "0 4px 16px rgba(0,0,0,0.25)",
        }}
      >
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: "500", color: "#ffffff" }}>{shown.message}</Text>
          {shown.description ? (
            <Text style={{ fontSize: 13, color: "#c7c7cc" }}>{shown.description}</Text>
          ) : null}
        </View>
        {shown.action ? (
          <Pressable
            hitSlop={10}
            onPress={() => {
              shown.action?.onClick();
              toast.dismiss(shown.id);
            }}
          >
            <Text style={{ fontSize: 15, fontWeight: "600", color: "#64b5ff" }}>
              {shown.action.label}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
}
