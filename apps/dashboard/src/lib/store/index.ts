// oxlint-disable typescript/no-explicit-any
import { createContext, useContext, useSyncExternalStore } from "react";
import { create, type StateCreator } from "zustand";
import { persist } from "zustand/middleware";

import { createDialogStore } from "./dialogStore";
import { createPreferencesStore } from "./preferencesStore";
import { preferencesStorage, type SavedPreferences } from "./saved-preferences";

export type StateSlice<T extends object> = StateCreator<T>;

type StateFromFunctions<T extends [...any]> = T extends [infer F, ...infer R]
  ? F extends (...args: any) => object
    ? StateFromFunctions<R> & ReturnType<F>
    : unknown
  : unknown;

type State = StateFromFunctions<[typeof createDialogStore, typeof createPreferencesStore]>;

const store = create<State>()(
  persist(
    (...a) => ({
      ...createDialogStore(...a),
      ...createPreferencesStore(...a),
    }),
    {
      name: "preferences",
      storage: preferencesStorage,
      partialize: ({ amountsHidden, sidebarCollapsed, setupDismissed }): SavedPreferences => ({
        amountsHidden,
        sidebarCollapsed,
        setupDismissed,
      }),
    },
  ),
);

/** What this visitor had saved, which the server only knows for each request. */
export const SavedPreferencesContext = createContext<SavedPreferences | null>(null);

export function useStore<T>(selector: (state: State) => T): T {
  const saved = useContext(SavedPreferencesContext);
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    // The first render, on the server and again in the browser.
    () => selector({ ...store.getInitialState(), ...saved }),
  );
}
