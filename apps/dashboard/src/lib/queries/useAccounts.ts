import type { Account, CreateAccount, UpdateAccount } from "@guilders/api/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, rpcJson, toastApiError } from "../api";
import { invalidateMoney } from "./invalidate";

export const queryKey = ["accounts"] as const;

export function useAccounts() {
  return useQuery<Account[], Error>({
    queryKey,
    queryFn: async () => rpcJson<Account[]>(await api.account.$get()),
  });
}

export function useAccount(accountId: number) {
  const queryClient = useQueryClient();
  return useQuery<Account | undefined, Error>({
    queryKey: [...queryKey, accountId],
    queryFn: async () => {
      const result = await rpcJson<{ account: Account; children: Account[] }>(
        await api.account[":id"].$get({ param: { id: String(accountId) } }),
      );
      return { ...result.account, children: result.children ?? [] } as Account;
    },
    enabled: !!accountId,
    // The list already has it, with its holdings as accounts of their own.
    placeholderData: () => {
      const accounts = queryClient.getQueryData<Account[]>(queryKey);
      const account = accounts?.find((item) => item.id === accountId);
      return (
        account && { ...account, children: accounts?.filter((item) => item.parent === accountId) }
      );
    },
  });
}

export function useAddAccount() {
  const queryClient = useQueryClient();
  return useMutation<Account, Error, CreateAccount>({
    mutationFn: async (account) =>
      rpcJson<Account>(
        await api.account.$post({
          json: account,
        }),
      ),
    onError: (error) => {
      console.error("Failed to add account:", error);
      toast.error("Failed to add account", {
        description: "Please try again later",
      });
    },
    onSuccess: (account) => {
      invalidateMoney(queryClient);
      toast.success(account.parent == null ? "Account added" : `${account.name} added`);
    },
  });
}

export function useUpdateAccount() {
  const queryClient = useQueryClient();
  return useMutation<Account, Error, { id: number; account: UpdateAccount }>({
    mutationFn: async ({ id, account }) =>
      rpcJson<Account>(
        await api.account[":id"].$put({
          param: { id: String(id) },
          json: account,
        }),
      ),
    onError: (error) => {
      toastApiError("That change wasn't saved", error);
    },
    onSuccess: () => {
      invalidateMoney(queryClient);
    },
  });
}

export function useRemoveAccount() {
  const queryClient = useQueryClient();
  return useMutation<number, Error, number>({
    mutationFn: async (accountId) => {
      await rpcJson(await api.account[":id"].$delete({ param: { id: String(accountId) } }));
      return accountId;
    },
    onError: (error) => {
      console.error("Failed to delete account:", error);
      toast.error("Failed to delete account", {
        description: "Please try again later",
      });
    },
    onSuccess: (accountId) => {
      queryClient.removeQueries({ queryKey: [...queryKey, accountId] });
      invalidateMoney(queryClient);
      toast.success("Deleted");
    },
  });
}
