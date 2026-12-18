/** The addresses our own pages are served from. Only these may use the login cookie. */
export function isOwnOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  return [process.env.BACKEND_URL, process.env.DASHBOARD_URL, process.env.DEV_TUNNEL_URL]
    .filter((url): url is string => !!url)
    .some((url) => new URL(url).origin === origin);
}

/** Names anyone can get a piece of. Browsers refuse a cookie for all of it. */
const COUNTRY_SUFFIX = /^(ac|co|com|edu|gov|net|org)\.[a-z]{2}$/;
const SHARED_HOSTS = new Set([
  "duckdns.org",
  "fly.dev",
  "ngrok.app",
  "ngrok.io",
  "nip.io",
  "onrender.com",
  "pages.dev",
  "sslip.io",
  "trycloudflare.com",
  "ts.net",
  "vercel.app",
  "workers.dev",
]);

/**
 * The domain the API and the dashboard share, such as `example.com` for `api.example.com` and
 * `money.example.com`. Null when they are on one host, or have nothing in common: the cookie then
 * belongs to that host alone. Cutting every name down to two parts doesn't work, because browsers
 * refuse cookies for `co.uk`, `duckdns.org` or half an IP address.
 */
export function sharedDomain(backendUrl: string, dashboardUrl: string): string | null {
  const backend = new URL(backendUrl).hostname;
  const dashboard = new URL(dashboardUrl).hostname;
  if (backend === dashboard || isAddress(backend) || isAddress(dashboard)) return null;

  const left = backend.split(".").toReversed();
  const right = dashboard.split(".").toReversed();
  const shared: string[] = [];
  while (left[shared.length] && left[shared.length] === right[shared.length]) {
    shared.push(left[shared.length]!);
  }
  const domain = shared.toReversed().join(".");
  const isPublic = COUNTRY_SUFFIX.test(domain) || SHARED_HOSTS.has(domain);
  return shared.length >= 2 && !isPublic ? domain : null;
}

function isAddress(hostname: string): boolean {
  return hostname.startsWith("[") || /^\d+(\.\d+){3}$/.test(hostname);
}
