import { Stack } from "expo-router/stack";

import { stackHeader, stackSubheader } from "@/lib/stack-header";
import { colors } from "@/theme/colors";

export const unstable_settings = { anchor: "index" };

export default function AccountsLayout() {
  return (
    <Stack
      screenOptions={{
        ...stackHeader(),
        headerTintColor: colors.label as string,
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: colors.groupedBackground },
      }}
    >
      <Stack.Screen name="index" options={{ title: "Accounts" }} />
      <Stack.Screen name="account/[id]" options={{ ...stackSubheader(), title: "" }} />
    </Stack>
  );
}
