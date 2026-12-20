const GIVE_UP_MS = 10_000;

/**
 * Opens another site. Settles when someone comes back with the Back button, or when nothing came of
 * it, such as when it opened an app. So what waits for it stays busy until the page is gone.
 */
export function leaveFor(url: string): Promise<void> {
  return new Promise((resolve) => {
    window.addEventListener("pageshow", () => resolve(), { once: true });
    setTimeout(resolve, GIVE_UP_MS);
    window.location.assign(url);
  });
}

/** Where to go after signing in. The address can say anything, so only pages in the app count. */
export function pageAfterLogin(redirect: string | undefined): string {
  if (!redirect?.startsWith("/")) return "/";
  const url = URL.parse(redirect, window.location.origin);
  return url?.origin === window.location.origin ? url.pathname + url.search + url.hash : "/";
}
