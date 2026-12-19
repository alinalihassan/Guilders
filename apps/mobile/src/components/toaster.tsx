import { View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";

import { Press, Words } from "@/components/plain/kit";
import { useFloatBottom } from "@/components/plain/tab-bar";
import { EDGE, usePlain } from "@/components/plain/theme";
import { toast, useToast } from "@/lib/toast";

/** The short line at the bottom that says what just happened, with a way to take it back. */
export function Toaster() {
  const shown = useToast();
  const plain = usePlain();
  const bottom = useFloatBottom();
  if (!shown) return null;
  return (
    <Animated.View
      key={shown.id}
      entering={FadeInDown.duration(180)}
      exiting={FadeOutDown.duration(180)}
      pointerEvents="box-none"
      style={{ position: "absolute", left: EDGE, right: EDGE, bottom }}
    >
      <View
        accessibilityRole="alert"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          minHeight: 56,
          paddingHorizontal: 22,
          paddingVertical: 10,
          borderRadius: 28,
          backgroundColor: plain.ink,
        }}
      >
        <View style={{ flex: 1 }}>
          <Words bold color={plain.page}>
            {shown.message}
          </Words>
          {shown.description ? (
            <Words size={15} color={plain.page} style={{ opacity: 0.7 }}>
              {shown.description}
            </Words>
          ) : null}
        </View>
        {shown.action ? (
          <Press
            hitSlop={14}
            onPress={() => {
              shown.action?.onClick();
              toast.dismiss(shown.id);
            }}
          >
            <Words bold color={plain.page} style={{ textDecorationLine: "underline" }}>
              {shown.action.label}
            </Words>
          </Press>
        ) : null}
      </View>
    </Animated.View>
  );
}
