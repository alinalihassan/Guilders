import { focusManager, QueryClient } from "@tanstack/react-query";
import { AppState } from "react-native";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

// A phone has no window to focus. Coming back to the app is the moment to look again, or what
// changed on the web or at the bank stays unseen until someone pulls to refresh.
AppState.addEventListener("change", (state) => focusManager.setFocused(state === "active"));
