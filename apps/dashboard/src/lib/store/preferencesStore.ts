import type { StateSlice } from ".";

export type PreferencesState = {
  amountsHidden: boolean;
  sidebarCollapsed: boolean;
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
  setupDismissed: false,
  toggleAmounts: () => set((state) => ({ amountsHidden: !state.amountsHidden })),
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  dismissSetup: () => set({ setupDismissed: true }),
});
