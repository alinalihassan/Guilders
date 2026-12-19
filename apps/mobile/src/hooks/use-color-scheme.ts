import { Appearance, useColorScheme as useRNColorScheme } from "react-native";

export type ResolvedColorScheme = "light" | "dark";

/** Effective light/dark scheme for navigation chrome and themed UI. */
export function useColorScheme(): ResolvedColorScheme {
  const colorScheme = useRNColorScheme();
  if (colorScheme === "dark") return "dark";
  if (colorScheme === "light") return "light";
  const device = Appearance.getColorScheme();
  return device === "dark" ? "dark" : "light";
}
