import { router } from "expo-router";
import { Stack } from "expo-router/stack";

import { toolbarIcon } from "@/lib/icons";
import { setPref } from "@/stores/prefs";

// Functions, not components: `Stack.Toolbar` only reads buttons that are its direct children.

/** The cog every tab ends its toolbar with, so it stays where it is from tab to tab. */
export function settingsButton() {
  return (
    <Stack.Toolbar.Button
      key="settings"
      icon={toolbarIcon("gearshape")}
      accessibilityLabel="Settings"
      onPress={() => router.push("/settings")}
    />
  );
}

export function hideAmountsButton(hidden: boolean) {
  return (
    <Stack.Toolbar.Button
      key="hide-amounts"
      icon={toolbarIcon(hidden ? "eye.slash" : "eye")}
      accessibilityLabel={hidden ? "Show amounts" : "Hide amounts"}
      onPress={() => setPref("amountsHidden", !hidden)}
    />
  );
}
