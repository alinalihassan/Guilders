import type { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";

import { createQueryClient } from "./lib/query-client";
import { routeTree } from "./routeTree.gen";

const NEEDS_LOGIN = new Set<string>(["/(pages)/(protected)", "/(pages)/(auth-flows)/onboarding/"]);

export type RouterContext = { queryClient: QueryClient };

export function getRouter() {
  const queryClient = createQueryClient(() => void leave());
  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Pointing at a link fetches its page and data, so they are often there before the click.
    defaultPreload: "intent",
  });

  /** Changing pages doesn't wait for a session check, so this is where an ended one is noticed. */
  const leave = async () => {
    const { matches, location } = router.state;
    if (!matches.some(({ routeId }) => NEEDS_LOGIN.has(routeId))) return;
    await router.navigate({ to: "/login", search: { redirect: location.href }, replace: true });
    queryClient.clear();
  };

  return router;
}
