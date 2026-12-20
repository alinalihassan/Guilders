import type { CreateTrade, Performance, Trade, Valuation } from "@guilders/api/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, rpcJson } from "../api";
import { invalidateMoney } from "./invalidate";

const param = (id: number) => ({ param: { id: String(id) } });

/** What an investment account, or one holding, has earned. */
export function usePerformance(accountId: number, enabled: boolean) {
  return useQuery({
    queryKey: ["performance", accountId],
    queryFn: async () =>
      rpcJson<Performance>(await api.account[":id"].performance.$get(param(accountId))),
    enabled,
  });
}

export function useTrades(accountId: number, enabled: boolean) {
  return useQuery({
    queryKey: ["trades", accountId],
    queryFn: async () => rpcJson<Trade[]>(await api.account[":id"].trade.$get(param(accountId))),
    enabled,
  });
}

export function useAddTrade(holdingId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (json: CreateTrade) =>
      rpcJson(await api.account[":id"].trade.$post({ ...param(holdingId), json })),
    onSuccess: () => void invalidateMoney(queryClient),
  });
}

export function useRemoveTrade() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => rpcJson(await api.account.trade[":id"].$delete(param(id))),
    onSuccess: () => invalidateMoney(queryClient),
    onError: (error) => toast.error("It wasn't removed", { description: error.message }),
  });
}

/** What the user said something was worth, newest first. */
export function useValuations(accountId: number, enabled: boolean) {
  return useQuery({
    queryKey: ["valuations", accountId],
    queryFn: async () =>
      rpcJson<Valuation[]>(await api.account[":id"].valuation.$get(param(accountId))),
    enabled,
  });
}

export function useSaveValuation(accountId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (json: Valuation) =>
      rpcJson(await api.account[":id"].valuation.$put({ ...param(accountId), json })),
    onSuccess: () => void invalidateMoney(queryClient),
  });
}

export function useRemoveValuation(accountId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (date: string) =>
      rpcJson(
        await api.account[":id"].valuation[":date"].$delete({
          param: { id: String(accountId), date },
        }),
      ),
    onSuccess: () => invalidateMoney(queryClient),
    onError: (error) => toast.error("It wasn't removed", { description: error.message }),
  });
}
