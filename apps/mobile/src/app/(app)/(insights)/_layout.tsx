import { Stack } from "expo-router/stack";

import { usePlain } from "@/components/plain/theme";

export const unstable_settings = { anchor: "index" };

/** Every page draws its own top, so there is no header. */
export default function SpendingLayout() {
  const plain = usePlain();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        scrollEdgeEffects: { top: "hidden" },
        contentStyle: { backgroundColor: plain.page },
      }}
    />
  );
}
