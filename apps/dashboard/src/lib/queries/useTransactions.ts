import type {
  Transaction,
  TransactionInsert,
  TransactionKind,
  TransactionSearchResult,
} from "@guilders/api/types";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, rpcJson, toastApiError } from "../api";
import { invalidateMoney } from "./invalidate";

export const queryKey = ["transactions"] as const;

function toTransactionJson(transaction: TransactionInsert) {
  return {
    ...transaction,
    timestamp:
      transaction.timestamp instanceof Date
        ? transaction.timestamp.toISOString()
        : new Date(transaction.timestamp).toISOString(),
  };
}

export type TransactionFilters = {
  from?: string;
  to?: string;
  q?: string;
  account?: number;
  category?: number;
  merchant?: number;
  type?: "spending" | "income" | "transfer" | "refund";
  review?: boolean;
};

export function useTransactionSearch(
  filters: TransactionFilters,
  { limit = 50, offset = 0, enabled = true } = {},
) {
  const query = Object.fromEntries(
    Object.entries({ ...filters, review: filters.review || undefined, limit, offset })
      .filter(([, value]) => value != null && value !== "")
      .map(([key, value]) => [key, String(value)]),
  );
  return useQuery({
    queryKey: [...queryKey, "search", query],
    queryFn: async () =>
      rpcJson<TransactionSearchResult>(await api.transaction.search.$get({ query })),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export type BulkUpdate = {
  ids: number[];
  category_id?: number | null;
  merchant_id?: number | null;
  kind?: TransactionKind;
  apply_to_similar?: boolean;
};

export function useBulkUpdateTransactions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (update: BulkUpdate) =>
      rpcJson<{ updated: number; similar: number }>(
        await api.transaction.bulk.$patch({ json: update }),
      ),
    onError: (error) => toastApiError("Those changes weren't saved", error),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export type ImportRow = { date: string; amount: number; description: string };

export function useImportTransactions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { account_id: number; update_balance: boolean; rows: ImportRow[] }) =>
      rpcJson<{ imported: number; skipped: number }>(
        await api.transaction.import.$post({ json: input }),
      ),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function useAddTransaction() {
  const queryClient = useQueryClient();
  return useMutation<Transaction, Error, TransactionInsert>({
    mutationFn: async (transaction) =>
      rpcJson<Transaction>(
        await api.transaction.$post({
          json: toTransactionJson(transaction),
        }),
      ),
    onError: (error) => {
      console.error("Failed to add transaction:", error);
      toast.error("Failed to add transaction", {
        description: "Please try again later",
      });
    },
    onSuccess: () => {
      invalidateMoney(queryClient);
      toast.success("Transaction added");
    },
  });
}

export function useUpdateTransaction() {
  const queryClient = useQueryClient();
  return useMutation<Transaction, Error, { transactionId: number; transaction: TransactionInsert }>(
    {
      mutationFn: async ({ transactionId, transaction }) =>
        rpcJson<Transaction>(
          await api.transaction[":id"].$put({
            param: { id: String(transactionId) },
            json: toTransactionJson(transaction),
          }),
        ),
      onError: (error) => {
        console.error("Failed to update transaction:", error);
        toast.error("Failed to update transaction", {
          description: "Please try again later",
        });
      },
      onSuccess: () => {
        invalidateMoney(queryClient);
        toast.success("Transaction updated");
      },
    },
  );
}

export function useRemoveTransaction() {
  const queryClient = useQueryClient();
  return useMutation<number, Error, Transaction>({
    mutationFn: async (transaction) => {
      await rpcJson(
        await api.transaction[":id"].$delete({ param: { id: String(transaction.id) } }),
      );
      return transaction.id;
    },
    onError: (error) => {
      console.error("Failed to delete transaction:", error);
      toast.error("Failed to delete transaction", {
        description: "Please try again later",
      });
    },
    onSuccess: () => {
      invalidateMoney(queryClient);
      toast.success("Transaction deleted");
    },
  });
}
