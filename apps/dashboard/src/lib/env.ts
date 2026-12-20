const env = import.meta.env;

/** Where everything is. Without settings of its own, that is the live site. */
export const clientEnv = {
  VITE_WEBSITE_URL: address(env.VITE_WEBSITE_URL, "https://guilders.app"),
  VITE_DASHBOARD_URL: address(env.VITE_DASHBOARD_URL, "https://dashboard.guilders.app"),
  VITE_API_URL: address(env.VITE_API_URL, "https://guilders.app"),
};

function address(value: string | undefined, fallback: string): string {
  if (value === undefined) return fallback;
  if (!URL.canParse(value)) throw new Error(`"${value}" in the dashboard's .env isn't an address`);
  return value;
}
