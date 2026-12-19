import { type ColorValue, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "@/theme/colors";

/** Material writes titles in sentence case ("Card view"); iOS keeps Title Case. */
export function platformTitle(title: string) {
  return Platform.OS === "android" ? title[0] + title.slice(1).toLowerCase() : title;
}

/**
 * Stack header chrome per platform: iOS uses the transparent Liquid Glass large-title bar;
 * Android uses a flat Material top app bar on the screen background. Spread inside render
 * (`...stackHeader()`) so theme colors are read for the current light/dark scheme.
 */
export function stackHeader() {
  const title = { color: colors.label as string };
  return Platform.OS === "ios"
    ? ({
        headerTransparent: true,
        headerShadowVisible: false,
        headerLargeTitle: true,
        headerBlurEffect: "none",
        headerTitleStyle: title,
      } as const)
    : ({
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.groupedBackground },
        headerTitleStyle: title,
        headerTintColor: colors.label as string,
      } as const);
}

/** Pushed sub-screens: same chrome without the large title. */
export function stackSubheader() {
  return { ...stackHeader(), headerLargeTitle: false } as const;
}

/**
 * Content style for stacks outside the tabs (Settings): on Android (edge-to-edge), end above
 * the system gesture bar. Tab stacks get that inset from NativeTabs.
 */
export function useModalContentStyle(backgroundColor: ColorValue) {
  const { bottom } = useSafeAreaInsets();
  return { backgroundColor, paddingBottom: Platform.OS === "android" ? bottom : 0 };
}
