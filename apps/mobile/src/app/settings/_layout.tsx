import { Stack } from "expo-router/stack";

import { stackSubheader, useModalContentStyle } from "@/lib/stack-header";
import { colors } from "@/theme/colors";

export default function SettingsLayout() {
  const contentStyle = useModalContentStyle(colors.groupedBackground);
  return (
    <Stack
      screenOptions={{
        ...stackSubheader(),
        headerTintColor: colors.label as string,
        headerBackButtonDisplayMode: "minimal",
        contentStyle,
      }}
    >
      <Stack.Screen name="index" options={{ title: "Settings" }} />
      <Stack.Screen name="categories" options={{ title: "Categories" }} />
      <Stack.Screen name="connections" options={{ title: "Connections" }} />
      <Stack.Screen name="password" options={{ title: "Password" }} />
    </Stack>
  );
}
