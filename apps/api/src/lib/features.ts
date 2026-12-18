import type { ProviderName } from "../providers/types";

/**
 * Parts of Guilders that are paused while the project runs without a company behind it.
 * The code and data stay in place; remove an entry here to switch that part back on.
 */
export const CHAT_PAUSED = true;
export const BILLING_PAUSED = true;

/** Bank connections that need a commercial contract. Bring-your-own-key providers keep working. */
const PAUSED_PROVIDERS = new Set<ProviderName>(["EnableBanking", "SnapTrade", "Teller"]);

export const PAUSED_PROVIDER_MESSAGE =
  "This bank connection is paused. Import a CSV file or use Lunch Flow instead.";

export function isProviderPaused(name: string | null | undefined): boolean {
  return PAUSED_PROVIDERS.has(name as ProviderName);
}
