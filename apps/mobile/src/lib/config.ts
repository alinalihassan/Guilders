import Constants from "expo-constants";

/** Where the API lives. Set `EXPO_PUBLIC_API_URL` to use your own server. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://guilders.app").replace(
  /\/$/,
  "",
);

export const DASHBOARD_URL = (
  process.env.EXPO_PUBLIC_DASHBOARD_URL ?? "https://dashboard.guilders.app"
).replace(/\/$/, "");

export const APP_VERSION = Constants.expoConfig?.version ?? "";

/** The colour a category has when none was picked. The same as the API's. */
export const DEFAULT_CATEGORY_COLOR = "#64748b";
