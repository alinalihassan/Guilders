import type { Budgets, CashFlow, Months, Recurring, SpendingPace } from "@guilders/api/types";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, rpcJson, toastApiError } from "../api";
import type { DateRange } from "../date-range";
import { toQuery, type TransactionFilters } from "./useTransactions";

const recurringKey = ["insights", "recurring"] as const;

export function useCashFlow(range: DateRange | undefined) {
  return useQuery({
    queryKey: ["insights", "cash-flow", range],
    queryFn: async () => rpcJson<CashFlow>(await api.insights["cash-flow"].$get({ query: range! })),
    enabled: !!range,
    placeholderData: keepPreviousData,
  });
}

export function useSpendingPace(month: string | undefined) {
  return useQuery({
    queryKey: ["insights", "spending-pace", month],
    queryFn: async () =>
      rpcJson<SpendingPace>(await api.insights["spending-pace"].$get({ query: { month: month! } })),
    enabled: !!month,
    placeholderData: keepPreviousData,
  });
}

/** The last twelve months of what the filters show, whatever period they are set to. */
export function useMonths(filters: TransactionFilters) {
  const query = toQuery({ ...filters, from: undefined, to: undefined });
  return useQuery({
    queryKey: ["insights", "months", query],
    queryFn: async () => rpcJson<Months>(await api.insights.months.$get({ query })),
    placeholderData: keepPreviousData,
  });
}

export function useBudgets(month: string | undefined) {
  return useQuery({
    queryKey: ["insights", "budgets", month],
    queryFn: async () =>
      rpcJson<Budgets>(await api.insights.budgets.$get({ query: { month: month! } })),
    enabled: !!month,
    placeholderData: keepPreviousData,
  });
}

export function useReviewCount() {
  return useQuery({
    queryKey: ["insights", "review-count"],
    queryFn: async () =>
      (await rpcJson<{ count: number }>(await api.insights["review-count"].$get())).count,
  });
}

export function useRecurring() {
  return useQuery({
    queryKey: recurringKey,
    queryFn: async () => rpcJson<Recurring[]>(await api.insights.recurring.$get()),
  });
}

type Cadence = Recurring["cadence"];
type NewRecurring =
  | { transaction_id: number; cadence: Cadence }
  | { merchant_id: number; amount: number; currency: string; cadence: Cadence; date: string };

/** Says that a payment repeats, or that one is coming. */
export function useAddRecurring() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (json: NewRecurring) =>
      rpcJson<{ key: string }>(await api.insights.recurring.$post({ json })),
    onError: (error) => toastApiError("That wasn't saved", error),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: recurringKey });
      toast.success("Added to recurring");
    },
  });
}

export function useChangeRecurring() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...json
    }: {
      id: number;
      cadence?: Cadence;
      amount?: number;
      date?: string;
    }) => rpcJson(await api.insights.recurring[":id"].$patch({ param: { id: String(id) }, json })),
    onError: (error) => toastApiError("That wasn't saved", error),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: recurringKey }),
  });
}

export function useDecideRecurring() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (decision: { keys: string[]; status: Recurring["status"] | "dismissed" }) =>
      rpcJson(await api.insights.recurring.$put({ json: decision })),
    onMutate: ({ keys, status }) => {
      const previous = queryClient.getQueryData<Recurring[]>(recurringKey);
      queryClient.setQueryData<Recurring[]>(recurringKey, (items) =>
        status === "dismissed"
          ? items?.filter((item) => !keys.includes(item.key))
          : items?.map((item) => (keys.includes(item.key) ? { ...item, status } : item)),
      );
      return previous;
    },
    onError: (error, _decision, previous) => {
      queryClient.setQueryData(recurringKey, previous);
      toastApiError("That wasn't saved", error);
    },
    onSuccess: (_result, { keys, status }, previous) => {
      if (status === "detected" || (status === "confirmed" && keys.length === 1)) return;
      const before = previous?.filter((item) => keys.includes(item.key)) ?? [];
      toast(status === "dismissed" ? "Removed from recurring" : `${keys.length} confirmed`, {
        action: {
          label: "Undo",
          onClick: async () => {
            for (const [answer, items] of Map.groupBy(before, (item) => item.status)) {
              const json = { keys: items.map((item) => item.key), status: answer };
              await api.insights.recurring.$put({ json });
            }
            queryClient.invalidateQueries({ queryKey: recurringKey });
          },
        },
      });
    },
  });
}
