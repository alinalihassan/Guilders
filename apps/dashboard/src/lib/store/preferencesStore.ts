import type { StateSlice } from ".";

export type PreferencesState = {
  amountsHidden: boolean;
  sidebarCollapsed: boolean;
  /** Whether it was opened or closed here, and not only restored after a reload. */
  sidebarMoved: boolean;
  setupDismissed: boolean;
};

export type PreferencesActions = {
  toggleAmounts: () => void;
  toggleSidebar: () => void;
  dismissSetup: () => void;
};

export const createPreferencesStore: StateSlice<PreferencesState & PreferencesActions> = (set) => ({
  amountsHidden: false,
  sidebarCollapsed: false,
  sidebarMoved: false,
  setupDismissed: false,
  toggleAmounts: () => set((state) => ({ amountsHidden: !state.amountsHidden })),
  toggleSidebar: () =>
    set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed, sidebarMoved: true })),
  dismissSetup: () => set({ setupDismissed: true }),
});
