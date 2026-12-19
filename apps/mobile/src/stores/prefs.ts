import { useSyncExternalStore } from "react";
import { Appearance } from "react-native";

import { storage } from "@/lib/storage";

export type AppearancePreference = "system" | "light" | "dark";

export const APPEARANCE_OPTIONS: { key: AppearancePreference; label: string }[] = [
  { key: "system", label: "System" },
  { key: "light", label: "Light" },
  { key: "dark", label: "Dark" },
];

type Prefs = {
  /** Shows dots in place of every amount, for when someone is looking along. */
  amountsHidden: boolean;
  appearance: AppearancePreference;
  /** Ask for Face ID, a fingerprint or the passcode when the app opens. */
  appLock: boolean;
  /** This device's push token while notifications are on. */
  pushToken: string | null;
};

const KEY = "guilders:prefs";
const DEFAULTS: Prefs = {
  amountsHidden: false,
  appearance: "system",
  appLock: false,
  pushToken: null,
};

let prefs = DEFAULTS;
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function applyAppearance(next: AppearancePreference) {
  Appearance.setColorScheme(next === "system" ? "unspecified" : next);
}

void storage
  .getItem(KEY)
  .then((stored) => {
    if (stored) prefs = { ...DEFAULTS, ...(JSON.parse(stored) as Partial<Prefs>) };
    applyAppearance(prefs.appearance);
  })
  .catch(() => {})
  .finally(() => {
    loaded = true;
    emit();
  });

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]) {
  prefs = { ...prefs, [key]: value };
  if (key === "appearance") applyAppearance(prefs.appearance);
  void storage.setItem(KEY, JSON.stringify(prefs));
  emit();
}

export function getPref<K extends keyof Prefs>(key: K): Prefs[K] {
  return prefs[key];
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePref<K extends keyof Prefs>(key: K): Prefs[K] {
  return useSyncExternalStore(subscribe, () => prefs[key]);
}

/** False until what was saved on this device has been read. */
export function usePrefsLoaded(): boolean {
  return useSyncExternalStore(subscribe, () => loaded);
}
