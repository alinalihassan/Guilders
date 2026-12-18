import type { UpdateUser, User } from "@guilders/api/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { authClient } from "../auth-client";
import { invalidateMoney } from "./invalidate";

export const queryKey = ["user"] as const;

function mapRawToUser(user: Record<string, unknown> | undefined): User {
  return {
    name: (user?.name as string) ?? "",
    email: (user?.email as string) ?? "",
    currency: (user?.currency as string) ?? "EUR",
    timeFormat: (user?.timeFormat as "12" | "24") ?? "24",
    country: (user?.country as string | null | undefined) ?? null,
  } as User;
}

export function useUser() {
  return useQuery<User, Error>({
    queryKey,
    queryFn: async () => {
      const { data: payload } = await authClient.getSession();
      const user = payload?.user as Record<string, unknown> | undefined;
      return mapRawToUser(user);
    },
  });
}

export function useUserToken() {
  return useQuery({
    queryKey: ["user-token"],
    queryFn: async () => {
      const { data: payload } = await authClient.getSession();
      return payload?.session?.token || null;
    },
  });
}

export function useUpdateUserSettings() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: UpdateUser) => {
      const updates: {
        currency?: string;
        timeFormat?: "12" | "24";
        country?: string | null;
      } = {};
      if (input.currency) updates.currency = input.currency;
      if (input.timeFormat !== undefined) updates.timeFormat = input.timeFormat;
      if (input.country !== undefined) updates.country = input.country;
      if (Object.keys(updates).length > 0) {
        const { error } = await authClient.updateUser(updates);
        if (error) throw new Error(error.message);
      }

      const { data: payload } = await authClient.getSession();
      const user = payload?.user as Record<string, unknown> | undefined;
      return mapRawToUser(user);
    },
    onSuccess: (data, input) => {
      queryClient.setQueryData(queryKey, data);
      // Every total is in this currency.
      if (input.currency) void invalidateMoney(queryClient);
    },
  });
}

export function useDeleteAccount() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const { error } = await authClient.deleteUser();
      if (error) throw new Error(error.message ?? "Failed to delete account");
    },
    onSuccess: () => {
      queryClient.clear();
    },
  });
}
