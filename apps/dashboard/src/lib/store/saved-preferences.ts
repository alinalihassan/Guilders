import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import type { PersistStorage } from "zustand/middleware";

import type { PreferencesState } from "./preferencesStore";

export type SavedPreferences = Omit<PreferencesState, "sidebarMoved">;

const COOKIE = "guilders-ui";
/** Where they were kept before, which the server couldn't read. */
const OLD_KEY = "guilders-dashboard-ui";
const YEAR_SECONDS = 365 * 24 * 60 * 60;

export function parsePreferences(cookies: string): SavedPreferences | null {
  const value = cookies.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]*)`))?.[1];
  if (!value) return null;
  try {
    return pick(JSON.parse(decodeURIComponent(value)));
  } catch {
    return null;
  }
}

export function preferencesCookie(preferences: SavedPreferences): string {
  const value = encodeURIComponent(JSON.stringify(preferences));
  return `${COOKIE}=${value}; Path=/; Max-Age=${YEAR_SECONDS}; SameSite=Lax`;
}

/** Anyone can write a cookie, so only a real yes counts. */
function pick(saved: Partial<SavedPreferences> | null | undefined): SavedPreferences {
  return {
    amountsHidden: saved?.amountsHidden === true,
    sidebarCollapsed: saved?.sidebarCollapsed === true,
    setupDismissed: saved?.setupDismissed === true,
  };
}

/** What was saved, for the server as well, so the first thing drawn is already right. */
export const readSavedPreferences = createIsomorphicFn()
  .server(() => parsePreferences(getRequest().headers.get("cookie") ?? ""))
  .client(() => parsePreferences(document.cookie));

function save(preferences: SavedPreferences) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = preferencesCookie(preferences) + secure;
}

function moveOldPreferences(): SavedPreferences | null {
  try {
    const old = localStorage.getItem(OLD_KEY);
    if (!old) return null;
    const preferences = pick(JSON.parse(old).state);
    save(preferences);
    localStorage.removeItem(OLD_KEY);
    return preferences;
  } catch {
    return null;
  }
}

/** Nothing on the server, where one store is shared by everyone. */
export const preferencesStorage: PersistStorage<SavedPreferences> | undefined =
  typeof document === "undefined"
    ? undefined
    : {
        getItem: () => {
          const state = parsePreferences(document.cookie) ?? moveOldPreferences();
          return state && { state, version: 0 };
        },
        setItem: (_name, { state }) => save(state),
        removeItem: () => {},
      };
