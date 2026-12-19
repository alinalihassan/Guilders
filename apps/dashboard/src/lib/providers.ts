/** The ways in that work, all with a key of your own. Anything else is paused. */
export const ACTIVE_PROVIDERS = {
  EnableBanking: "Enable Banking",
  Trading212: "Trading 212",
  LunchFlow: "Lunch Flow",
} as const;

export type ActiveProvider = keyof typeof ACTIVE_PROVIDERS;

export function isActiveProvider(name: string | null | undefined): name is ActiveProvider {
  return !!name && name in ACTIVE_PROVIDERS;
}
