import type { QueryClient } from "@tanstack/react-query";

/** Runs something once no query is loading any more. Returns how to call it off. */
export function whenQuiet(queryClient: QueryClient, run: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const check = () => {
    clearTimeout(timer);
    // One answer often starts the next query, so look again a moment later.
    if (queryClient.isFetching() === 0) {
      timer = setTimeout(() => {
        stop();
        run();
      }, 50);
    }
  };
  const unsubscribe = queryClient.getQueryCache().subscribe(check);
  const stop = () => {
    clearTimeout(timer);
    unsubscribe();
  };
  check();
  return stop;
}
