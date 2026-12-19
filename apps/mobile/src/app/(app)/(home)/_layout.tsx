import { Stack } from "expo-router/stack";

import { stackSubheader } from "@/lib/stack-header";
import { colors } from "@/theme/colors";

export const unstable_settings = { anchor: "index" };

export default function MoneyLayout() {
  return (
    <Stack
      screenOptions={{
        ...stackSubheader(),
        headerTintColor: colors.label as string,
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: colors.groupedBackground },
      }}
    >
      <Stack.Screen
        name="index"
        options={{ title: "Money", headerShown: false, scrollEdgeEffects: { top: "hidden" } }}
      />
      <Stack.Screen name="account/[id]" options={{ title: "" }} />
    </Stack>
  );
}
