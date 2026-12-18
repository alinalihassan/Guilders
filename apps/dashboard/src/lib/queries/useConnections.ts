import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, rpcJson } from "@/lib/api";

import { invalidateMoney } from "./invalidate";
import { queryKey as categoryQueryKey } from "./useCategories";
import { queryKey as providerConnectionQueryKey } from "./useProviderConnections";

export function useConnectApiKey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ providerId, apiKey }: { providerId: string; apiKey: string }) =>
      rpcJson<{ success: boolean; accounts: number; institutions: number }>(
        await api.connections["api-key"].$post({
          json: { provider_id: providerId, api_key: apiKey },
        }),
      ),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: providerConnectionQueryKey });
      invalidateMoney(queryClient);
      toast.success("Lunch Flow connected", {
        description:
          result.accounts > 0
            ? `Imported ${result.accounts} account${result.accounts === 1 ? "" : "s"}.`
            : "API key saved. No active accounts were found yet.",
      });
    },
    onError: (error) => {
      console.error("Failed to connect Lunch Flow:", error);
      toast.error("Failed to connect Lunch Flow", {
        description: error.message,
      });
    },
  });
}

export function useDeregisterConnection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (providerId: string) =>
      rpcJson(await api.connections.deregister.$post({ json: { provider_id: providerId } })),
    onSuccess: () => {
      invalidateMoney(queryClient);
    },
    onError: (error) => {
      console.error("Failed to deregister connection:", error);
      toast.error("Failed to deregister connection", {
        description: error.message,
      });
    },
  });
}

export function useSyncAccount() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ accountId }: { accountId: string }): Promise<void> => {
      await rpcJson(await api.connections.sync.$post({ json: { account_id: accountId } }));
    },
    onSuccess: () => {
      invalidateMoney(queryClient);
      queryClient.invalidateQueries({ queryKey: categoryQueryKey });
      toast.success("Account data synced");
    },
    onError: (error) => {
      console.error("Failed to sync account data:", error);
      toast.error("Failed to sync data", {
        description: error.message,
      });
    },
  });
}
