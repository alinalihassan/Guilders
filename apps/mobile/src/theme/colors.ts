import { Color } from "expo-router";
import { Appearance, Platform } from "react-native";

/**
 * Getters, not values: on Android `Color.android.dynamic.*` resolves to a concrete color for the
 * current scheme when read, so reading at render picks up Appearance.setColorScheme changes.
 */
export const colors = {
  get label() {
    return Platform.select({
      ios: Color.ios.label,
      android: Color.android.dynamic.onSurface,
      default: "#000000",
    })!;
  },
  get secondaryLabel() {
    return Platform.select({
      ios: Color.ios.secondaryLabel,
      android: Color.android.dynamic.onSurfaceVariant,
      default: "#3c3c43",
    })!;
  },
  get separator() {
    return Platform.select({
      ios: Color.ios.separator,
      android: Color.android.dynamic.outlineVariant,
      default: "#c6c6c8",
    })!;
  },
  get systemBackground() {
    return Platform.select({
      ios: Color.ios.systemBackground,
      android: Color.android.dynamic.surface,
      default: "#ffffff",
    })!;
  },
  // Classic iOS grey grouped background (screens).
  get groupedBackground() {
    return Platform.select({
      ios: Color.ios.systemGroupedBackground,
      android: Color.android.dynamic.surfaceContainer,
      default: "#f2f2f7",
    })!;
  },
  // White cards/rows sitting on the grouped background. Android's `surfaceBright` stays above
  // `surfaceContainer` in dark mode too (plain `surface` would sink below the screen).
  get groupedCard() {
    return Platform.select({
      ios: Color.ios.secondarySystemGroupedBackground,
      android: Color.android.dynamic.surfaceBright,
      default: "#ffffff",
    })!;
  },
  // Subtle inner fill for chips / stat tiles.
  get fill() {
    return Platform.select({
      ios: Color.ios.tertiarySystemFill,
      android: Color.android.dynamic.surfaceContainerHigh,
      default: "rgba(118,118,128,0.12)",
    })!;
  },
  get systemBlue() {
    return Platform.select({
      ios: Color.ios.systemBlue,
      android: Color.android.dynamic.primary,
      default: "#0a84ff",
    })!;
  },
  get accent() {
    return Platform.select({
      ios: Color.ios.systemBlue,
      android: Color.android.dynamic.primary,
      default: "#0a84ff",
    })!;
  },
  /** Text on the accent colour. */
  get onAccent() {
    return Platform.select({ android: Color.android.dynamic.onPrimary, default: "#ffffff" })!;
  },
  get destructive() {
    return Platform.select({
      ios: Color.ios.systemRed,
      android: Color.android.dynamic.error,
      default: "#ff3b30",
    })!;
  },
  get tertiaryLabel() {
    return Platform.select({
      ios: Color.ios.tertiaryLabel,
      android: Color.android.dynamic.outline,
      default: "#8e8e93",
    })!;
  },
  /** Money coming in. */
  get positive() {
    return Platform.select({
      ios: Color.ios.systemGreen,
      default: Appearance.getColorScheme() === "dark" ? "#6dd58c" : "#1e8e3e",
    })!;
  },
  /** Something to look at: a budget that is nearly used, a bill that renews. */
  get attention() {
    return Platform.select({
      ios: Color.ios.systemOrange,
      default: Appearance.getColorScheme() === "dark" ? "#ffb95c" : "#b26a00",
    })!;
  },
  // Soft blue selection highlight (e.g. current printing row).
  /** Selected-row fill: soft system blue on iOS, Material's secondary container on Android. */
  get accentSoft() {
    return Platform.select({
      android: Color.android.dynamic.secondaryContainer,
      default: "rgba(10,132,255,0.14)",
    })!;
  },
};

/** What each kind of account is drawn in. The same as on the web. */
export const GROUP_COLORS = {
  cash: "#3e84f7",
  investments: "#34b3a8",
  property: "#b263ea",
  debts: "#eb4b63",
} as const;

/** A concrete colour for places that can't take a platform colour, such as SVG. */
export function chartColors() {
  const dark = Appearance.getColorScheme() === "dark";
  return {
    line: dark ? "#5aa2ff" : "#0a6cff",
    /** The colour of text, for a line that should read as part of the page. */
    ink: dark ? "#ffffff" : "#111111",
    spending: dark ? "#8e99ab" : "#5b6578",
    income: dark ? "#4cc38a" : "#1e9e5a",
    grid: dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)",
    label: dark ? "#9aa0a6" : "#6b7280",
    over: dark ? "#ff6b6b" : "#e03131",
    /** What a card is made of, to ring a dot that sits on one. */
    surface: dark ? "#1c1c1e" : "#ffffff",
  };
}

export const RADIUS = Platform.OS === "ios" ? 14 : 16;
