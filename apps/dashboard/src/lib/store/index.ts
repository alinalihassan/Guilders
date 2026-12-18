// oxlint-disable typescript/no-explicit-any
import { create, type StateCreator } from "zustand";
import { persist } from "zustand/middleware";

import { createDialogStore } from "./dialogStore";
import { createPreferencesStore } from "./preferencesStore";

export type StateSlice<T extends object> = StateCreator<T>;

type StateFromFunctions<T extends [...any]> = T extends [infer F, ...infer R]
  ? F extends (...args: any) => object
    ? StateFromFunctions<R> & ReturnType<F>
    : unknown
  : unknown;

type State = StateFromFunctions<[typeof createDialogStore, typeof createPreferencesStore]>;

const STORAGE_KEY = "guilders-dashboard-ui";

export const useStore = create<State>()(
  persist(
    (...a) => ({
      ...createDialogStore(...a),
      ...createPreferencesStore(...a),
    }),
    {
      name: STORAGE_KEY,
      // Loaded after the first render, so the server and the browser start out the same.
      skipHydration: true,
      partialize: (state) => ({
        amountsHidden: state.amountsHidden,
        sidebarCollapsed: state.sidebarCollapsed,
        setupDismissed: state.setupDismissed,
      }),
    },
  ),
);
