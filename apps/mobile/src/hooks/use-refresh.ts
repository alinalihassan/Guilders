import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

/** Pull to refresh: asks for everything on screen again. */
export function useRefresh() {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    void queryClient.invalidateQueries().finally(() => setRefreshing(false));
  };
  return { refreshing, onRefresh };
}
