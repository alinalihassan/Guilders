import { Stack } from "expo-router/stack";

import { stackHeader } from "@/lib/stack-header";
import { colors } from "@/theme/colors";

export const unstable_settings = { anchor: "index" };

export default function TransactionsLayout() {
  return (
    <Stack
      screenOptions={{
        ...stackHeader(),
        headerTintColor: colors.label as string,
        contentStyle: { backgroundColor: colors.groupedBackground },
      }}
    >
      <Stack.Screen
        name="index"
        options={{ title: "Activity", headerShown: false, scrollEdgeEffects: { top: "hidden" } }}
      />
    </Stack>
  );
}
