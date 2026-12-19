import { Stack } from "expo-router/stack";

import { stackHeader } from "@/lib/stack-header";
import { colors } from "@/theme/colors";

export const unstable_settings = { anchor: "index" };

export default function SpendingLayout() {
  return (
    <Stack
      screenOptions={{
        ...stackHeader(),
        headerTintColor: colors.label as string,
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: colors.groupedBackground },
      }}
    >
      <Stack.Screen
        name="index"
        options={{ title: "Spending", headerShown: false, scrollEdgeEffects: { top: "hidden" } }}
      />
      <Stack.Screen name="plans" options={{ title: "Budgets" }} />
    </Stack>
  );
}
