import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

import { ApiError, isRateLimitError } from "./api";

/** `onSignedOut` runs when the API no longer knows who is asking. */
export function createQueryClient(onSignedOut: () => void) {
  const onError = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401) onSignedOut();
  };
  return new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (isRateLimitError(error)) return false;
          if (error instanceof ApiError && error.status === 401) return false;
          return failureCount < 2;
        },
      },
      mutations: {
        retry: false,
      },
    },
  });
}
