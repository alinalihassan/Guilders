import { router } from "expo-router";
import { Stack } from "expo-router/stack";

import { toolbarIcon } from "@/lib/icons";
import { setPref } from "@/stores/prefs";

// Functions, not components: `Stack.Toolbar` only reads buttons that are its direct children.

/**
 * The cog every tab ends its toolbar with. iOS swaps a tab's whole header at once, so it gets its
 * own glass circle: that looks the same on every tab, whatever the buttons beside it are.
 */
export function settingsButton() {
  return (
    <Stack.Toolbar.Button
      key="settings"
      icon={toolbarIcon("gearshape")}
      separateBackground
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
