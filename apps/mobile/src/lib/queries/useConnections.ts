import type { Institution, InstitutionConnections } from "@guilders/api/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Linking } from "react-native";

import { api, rpcJson } from "@/lib/api";
import { toast } from "@/lib/toast";

import { invalidateMoney } from "./invalidate";
import { queryKey as categoryQueryKey } from "./useCategories";
import { queryKey as providerConnectionQueryKey } from "./useProviderConnections";

const institutionConnectionQueryKey = ["institution-connections"] as const;

export type Connection = InstitutionConnections[number];

export function useInstitutionConnections() {
  return useQuery<InstitutionConnections, Error>({
    queryKey: institutionConnectionQueryKey,
    queryFn: async () => rpcJson(await api["institution-connection"].$get()),
    refetchInterval: ({ state }) => (state.data?.some(isUpdating) ? CHECK_EVERY_MS : false),
  });
}

const CHECK_EVERY_MS = 2000;

/** An update is in line or on its way. */
export function isUpdating(connection: Connection): boolean {
  return connection.sync_status === "queued" || connection.sync_status === "running";
}

/** Puts an update in line. The list of connections follows how it goes. */
export function useSyncConnection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (connection: Connection) =>
      rpcJson(
        await api["institution-connection"][":id"].sync.$post({
          param: { id: String(connection.id) },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: institutionConnectionQueryKey }),
    onError: (error) => toast.error("Couldn't start the update", { description: error.message }),
  });
}

/** Everything that changes when a connection comes or goes. */
export function useRefreshConnections() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: institutionConnectionQueryKey }),
      queryClient.invalidateQueries({ queryKey: providerConnectionQueryKey }),
      queryClient.invalidateQueries({ queryKey: ["institutions"] }),
      invalidateMoney(queryClient),
    ]);
}

/** Saves a key. What went wrong is shown by the form, next to the fields to fix. */
export function useConnectApiKey() {
  const refresh = useRefreshConnections();
  return useMutation({
    mutationFn: async (input: { providerId: number; apiKey: string; apiSecret?: string }) =>
      rpcJson<{ success: boolean; accounts: number; institutions: number }>(
        await api.connections["api-key"].$post({
          json: {
            provider_id: String(input.providerId),
            api_key: input.apiKey,
            api_secret: input.apiSecret,
          },
        }),
      ),
    onSuccess: refresh,
  });
}

export function useEnableBankingSetup() {
  return useQuery({
    queryKey: ["enable-banking-setup"],
    staleTime: Infinity,
    queryFn: async () =>
      rpcJson<{ redirect_url: string | null }>(await api.connections["enable-banking"].$get()),
  });
}

export function useBanks(providerId: number, country: string) {
  return useQuery<Institution[], Error>({
    queryKey: ["institutions", providerId, country],
    enabled: !!country,
    staleTime: 60 * 60 * 1000,
    queryFn: async () =>
      rpcJson(await api.institution.$get({ query: { country, provider_id: String(providerId) } })),
  });
}

/** Leaves the app for the bank, which sends you back to the connections page. */
export function useConnectBank() {
  return useMutation({
    mutationFn: async (input: { providerId: number; institutionId: number }) =>
      rpcJson<{ redirectURI: string }>(
        await api.connections.$post({
          json: {
            provider_id: String(input.providerId),
            institution_id: String(input.institutionId),
          },
        }),
      ),
    onSuccess: ({ redirectURI }) => void Linking.openURL(redirectURI),
    onError: (error) => toast.error("Couldn't open your bank", { description: error.message }),
  });
}

export function useDisconnect() {
  const refresh = useRefreshConnections();
  return useMutation({
    mutationFn: async (connection: Connection) =>
      rpcJson(
        await api.connections.institution[":id"].$delete({ param: { id: String(connection.id) } }),
      ),
    onSuccess: async (_result, connection) => {
      await refresh();
      toast.success(`${connection.institution.name} disconnected`);
    },
    onError: (error) => toast.error("That didn't work", { description: error.message }),
  });
}

/** Removes a provider's key and everything that came in through it. */
export function useDeregisterConnection() {
  const refresh = useRefreshConnections();
  return useMutation({
    mutationFn: async (providerId: number) =>
      rpcJson(
        await api.connections.deregister.$post({ json: { provider_id: String(providerId) } }),
      ),
    onSuccess: refresh,
    onError: (error) => toast.error("That didn't work", { description: error.message }),
  });
}

export function useSyncAccount() {
  const queryClient = useQueryClient();
  const refresh = useRefreshConnections();
  return useMutation({
    mutationFn: async ({ accountId }: { accountId: number }): Promise<void> => {
      await rpcJson(await api.connections.sync.$post({ json: { account_id: String(accountId) } }));
    },
    onSuccess: async () => {
      await refresh();
      void queryClient.invalidateQueries({ queryKey: categoryQueryKey });
      toast.success("Up to date");
    },
    onError: (error) => {
      // A key or approval that ran out also changes how the connection is shown.
      void refresh();
      toast.error("Couldn't update this account", { description: error.message });
    },
  });
}
