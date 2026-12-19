import { useQueryClient } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";

/**
 * Pull to refresh: asks for everything on screen again. Coming back to the screen does the same
 * for what is no longer fresh, since a tab stays mounted and would keep showing what it had.
 */
export function useRefresh() {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      // The first time, the screen's own queries are just starting.
      if (seen.current) void queryClient.refetchQueries({ stale: true, type: "active" });
      seen.current = true;
    }, [queryClient]),
  );
  const onRefresh = () => {
    setRefreshing(true);
    void queryClient.invalidateQueries().finally(() => setRefreshing(false));
  };
  return { refreshing, onRefresh };
}
