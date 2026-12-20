import type {
  Budgets,
  CashFlow,
  Category,
  Months,
  Recurring,
  SpendingPace,
} from "@guilders/api/types";
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

import { api, rpcJson, toastApiError } from "../api";
import type { DateRange } from "../date-range";
import { toastWithUndo } from "../undo";
import { queryKey as categoriesKey } from "./useCategories";
import { toQuery, type TransactionFilters } from "./useTransactions";

const recurringKey = ["insights", "recurring"] as const;
const budgetsKey = ["insights", "budgets"] as const;

type BudgetChange = { category_id: number; budget: string | null };

export const cashFlowOptions = (range: DateRange | undefined) =>
  queryOptions({
    queryKey: ["insights", "cash-flow", range],
    queryFn: async () => rpcJson<CashFlow>(await api.insights["cash-flow"].$get({ query: range! })),
  });

export function useCashFlow(range: DateRange | undefined) {
  return useQuery({
    ...cashFlowOptions(range),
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

export const budgetsOptions = (month: string | undefined) =>
  queryOptions({
    queryKey: [...budgetsKey, month],
    queryFn: async () =>
      rpcJson<Budgets>(await api.insights.budgets.$get({ query: { month: month! } })),
  });

export function useBudgets(month: string | undefined) {
  return useQuery({
    ...budgetsOptions(month),
    enabled: !!month,
    placeholderData: keepPreviousData,
  });
}

/** Sets, changes or (with null) takes away budgets, and offers to take that back. */
export function useSetBudgets() {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: categoriesKey }),
      queryClient.invalidateQueries({ queryKey: budgetsKey }),
    ]);
  const save = async (budgets: BudgetChange[]) =>
    rpcJson(await api.insights.budgets.$put({ json: { budgets } }));
  return useMutation({
    mutationFn: save,
    onMutate: (changes) => {
      const ids = new Map(changes.map((item) => [item.category_id, item.budget]));
      const before = queryClient
        .getQueryData<Category[]>(categoriesKey)
        ?.filter((item) => ids.has(item.id))
        .map((item) => ({ category_id: item.id, budget: item.monthly_budget }));
      // Or the old amount would show again until the answer is in.
      queryClient.setQueriesData<Budgets>(
        { queryKey: budgetsKey },
        (data) =>
          data && {
            ...data,
            budgets: data.budgets.map((item) => ({
              ...item,
              budget: Number(ids.get(item.category_id) ?? item.budget),
            })),
          },
      );
      return before;
    },
    onError: (error) => {
      toastApiError("That budget wasn't saved", error);
      void refresh();
    },
    onSuccess: (_result, changes, before) => {
      const message =
        changes.length > 1
          ? `${changes.length} budgets set`
          : changes[0]?.budget == null
            ? "Budget removed"
            : "Budget saved";
      if (before?.length !== changes.length) toast(message);
      else {
        toastWithUndo(message, () => {
          save(before)
            .catch((error: unknown) => toastApiError("That budget wasn't put back", error))
            .finally(refresh);
        });
      }
      return refresh();
    },
  });
}

export function useReviewCount() {
  return useQuery({
    queryKey: ["insights", "review-count"],
    queryFn: async () =>
      (await rpcJson<{ count: number }>(await api.insights["review-count"].$get())).count,
  });
}

export const recurringOptions = queryOptions({
  queryKey: recurringKey,
  queryFn: async () => rpcJson<Recurring[]>(await api.insights.recurring.$get()),
});

export function useRecurring() {
  return useQuery(recurringOptions);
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
