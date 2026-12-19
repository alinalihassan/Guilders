import { useColorScheme } from "@/hooks/use-color-scheme";

export const MEDIUM = "Instrument-Medium";
export const BOLD = "Instrument-SemiBold";

export const PLAIN_FONTS = {
  [MEDIUM]: require("../../../assets/fonts/Instrument-Medium.ttf"),
  [BOLD]: require("../../../assets/fonts/Instrument-SemiBold.ttf"),
};

/** The green of the app's icon, and what is written on it. */
const GREEN = "#193029";
const OFF_WHITE = "#f5f3ec";

/** Side margin of every page. */
export const EDGE = 20;
/** How much room the floating bar needs at the end of a page. */
export const BAR_ROOM = 130;

// `accent` marks what to look at on a page, and fills the page where money is entered.
const LIGHT = {
  page: "#ffffff",
  ink: GREEN,
  quiet: "#6a756f",
  soft: "#f1f1ed",
  accent: GREEN,
  onAccent: OFF_WHITE,
};
const DARK = {
  page: "#0b1613",
  ink: OFF_WHITE,
  quiet: "#8d9a93",
  soft: GREEN,
  accent: OFF_WHITE,
  onAccent: GREEN,
};

/** Green on white, or off-white on green in the dark. The rest is a shade of those. */
export function usePlain() {
  return useColorScheme() === "dark" ? DARK : LIGHT;
}

// How wide the characters of a figure are, as a part of its size.
const WIDTHS: Record<string, number> = {
  "0": 0.677,
  "1": 0.387,
  "2": 0.557,
  "3": 0.579,
  "4": 0.615,
  "5": 0.581,
  "6": 0.615,
  "7": 0.561,
  "8": 0.598,
  "9": 0.619,
  ",": 0.275,
  ".": 0.275,
  "•": 0.336,
  "-": 0.493,
  "€": 0.715,
  "£": 0.6,
  $: 0.637,
};

/** Large type is set this much closer together. */
export const TIGHT = 0.045;

/** The size at which a text fills the width, up to the largest one. */
export function fitSize(text: string, width: number, largest = 88) {
  let em = 0;
  for (const character of text) em += (WIDTHS[character] ?? 0.62) - TIGHT;
  return Math.min(largest, Math.floor(width / Math.max(em, 0.5)));
}
