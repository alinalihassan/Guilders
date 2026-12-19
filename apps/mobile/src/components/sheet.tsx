import { router } from "expo-router";
import { Stack } from "expo-router/stack";
import { Platform } from "react-native";

import { toolbarIcon } from "@/lib/icons";
import { colors } from "@/theme/colors";

/** The way out of a sheet. Android's title bar already has a back arrow. */
export function SheetClose() {
  if (Platform.OS !== "ios") return null;
  return (
    <Stack.Toolbar placement="left" tintColor={colors.label}>
      <Stack.Toolbar.Button
        icon={toolbarIcon("xmark")}
        accessibilityLabel="Close"
        onPress={() => router.back()}
      />
    </Stack.Toolbar>
  );
}
