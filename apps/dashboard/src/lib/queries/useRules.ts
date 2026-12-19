import type {
  Rule,
  RuleInsert,
  RuleOverview,
  RulePreview,
  RulesAtWork,
  SavedRule,
} from "@guilders/api/types";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, rpcJson, toastApiError } from "../api";
import { toastWithUndo } from "../undo";
import { invalidateMoney } from "./invalidate";

export const queryKey = ["rules"] as const;
const overviewKey = ["rules", "overview"] as const;

const payments = (count: number) => (count === 1 ? "1 payment" : `${count} payments`);

/** Rules change what payments look like everywhere, so everything about money is fetched again. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey });
    void invalidateMoney(queryClient);
  };
}

export function useRules() {
  return useQuery({
    queryKey,
    queryFn: async (): Promise<Rule[]> => rpcJson<Rule[]>(await api.rule.$get()),
  });
}

/** What decides categories today, and names that are worth a rule. */
export function useRulesOverview() {
  return useQuery({
    queryKey: overviewKey,
    queryFn: async () => rpcJson<RuleOverview>(await api.rule.overview.$get()),
  });
}

/**
 * The rules that fit one payment. `version` is whatever of the payment they depend on, so a
 * change to it asks again.
 */
export function useRulesAtWork(transactionId: number, version: unknown, enabled: boolean) {
  return useQuery({
    queryKey: ["rules", "matching", transactionId, version],
    queryFn: async () =>
      rpcJson<RulesAtWork>(
        await api.rule.matching[":transactionId"].$get({
          param: { transactionId: String(transactionId) },
        }),
      ),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** What saving a rule would do. Asked again as the rule is written. */
export function useRulePreview(
  rule: RuleInsert & { id?: number; transaction_id?: number },
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["rules", "preview", rule],
    queryFn: async () => rpcJson<RulePreview>(await api.rule.preview.$post({ json: rule })),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry: false,
  });
}

const createRule = async (rule: RuleInsert) =>
  rpcJson<SavedRule>(await api.rule.$post({ json: rule }));
const removeRule = async (id: number) =>
  rpcJson<{ changed: number }>(await api.rule[":id"].$delete({ param: { id: String(id) } }));

export function useSaveRule() {
  const refresh = useRefresh();
  return useMutation<SavedRule, Error, { id?: number; rule: RuleInsert }>({
    mutationFn: async ({ id, rule }) =>
      id == null
        ? createRule(rule)
        : rpcJson<SavedRule>(await api.rule[":id"].$put({ param: { id: String(id) }, json: rule })),
    onError: (error) => toastApiError("Couldn’t save the rule", error),
    onSuccess: (saved, { id }) => {
      refresh();
      const what = saved.changed ? `${payments(saved.changed)} changed` : "No payments changed";
      // A new rule is taken back by deleting it, which also puts the payments back.
      if (id == null) {
        toastWithUndo("Rule added", () => void removeRule(saved.id).then(refresh, refresh), {
          description: `${what}. New ones follow it as they come in.`,
        });
      } else {
        toast("Rule saved", { description: `${what}.` });
      }
    },
  });
}

export function useToggleRule() {
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  return useMutation<SavedRule, Error, { id: number; enabled: boolean }>({
    mutationFn: async ({ id, enabled }) =>
      rpcJson<SavedRule>(
        await api.rule[":id"].$put({ param: { id: String(id) }, json: { enabled } }),
      ),
    onMutate: ({ id, enabled }) => {
      queryClient.setQueryData<Rule[]>(queryKey, (rules) =>
        rules?.map((rule) => (rule.id === id ? { ...rule, enabled } : rule)),
      );
    },
    onError: (error) => {
      toastApiError("Couldn’t change the rule", error);
      void queryClient.invalidateQueries({ queryKey });
    },
    onSuccess: (saved) => {
      refresh();
      toast(saved.enabled ? "Rule switched on" : "Rule switched off", {
        description: saved.changed
          ? saved.enabled
            ? `${payments(saved.changed)} changed.`
            : `${payments(saved.changed)} went back to how they were.`
          : undefined,
      });
    },
  });
}

export function useRemoveRule() {
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  return useMutation<{ changed: number }, Error, Rule>({
    mutationFn: (rule) => removeRule(rule.id),
    onError: (error) => toastApiError("Couldn’t delete the rule", error),
    onSuccess: ({ changed }, rule) => {
      const order = queryClient.getQueryData<Rule[]>(queryKey)?.map((item) => item.id) ?? [];
      refresh();
      // Back as it was, in the place it had.
      const undo = async () => {
        const again = await createRule(rule);
        const ids = order.map((id) => (id === rule.id ? again.id : id));
        if (ids.length > 1) await api.rule.order.$put({ json: { ids } });
      };
      toastWithUndo(
        "Rule deleted",
        () =>
          void undo().then(refresh, (error) => {
            toastApiError("Couldn’t put the rule back", error);
            refresh();
          }),
        {
          description: changed ? `${payments(changed)} went back to how they were.` : undefined,
        },
      );
    },
  });
}

/** Shows the new order at once, and fetches what it changed. */
export function useReorderRules() {
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  return useMutation<{ changed: number }, Error, number[]>({
    mutationFn: async (ids) =>
      rpcJson<{ changed: number }>(await api.rule.order.$put({ json: { ids } })),
    onMutate: (ids) => {
      queryClient.setQueryData<Rule[]>(queryKey, (rules) =>
        rules?.toSorted((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)),
      );
    },
    onError: (error) => {
      toastApiError("Couldn’t change the order", error);
      void queryClient.invalidateQueries({ queryKey });
    },
    onSuccess: ({ changed }) => {
      refresh();
      if (changed) toast(`${payments(changed)} changed with the new order`);
    },
  });
}
