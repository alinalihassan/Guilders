import type {
  Tag,
  Transaction,
  TransactionInsert,
  TransactionKind,
  TransactionSearchResult,
  TransactionSnapshot,
} from "@guilders/api/types";
import {
  type InfiniteData,
  infiniteQueryOptions,
  keepPreviousData,
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

import { api, rpcJson, toastApiError } from "../api";
import { invalidateMoney } from "./invalidate";
import { queryKey as tagsKey } from "./useTags";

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

/** Filters on payments without a category. */
export const NO_CATEGORY = 0;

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

/** Filters the way the API takes them, without the empty ones. */
export function toQuery(filters: TransactionFilters): Record<string, string> {
  return Object.fromEntries(
    Object.entries({ ...filters, review: filters.review || undefined })
      .filter(([, value]) => value != null && value !== "")
      .map(([key, value]) => [key, String(value)]),
  );
}

export function useTransactionSearch(
  filters: TransactionFilters,
  { limit = 50, offset = 0, enabled = true } = {},
) {
  const query = { ...toQuery(filters), limit: String(limit), offset: String(offset) };
  return useQuery({
    queryKey: [...queryKey, "search", query],
    queryFn: async () =>
      rpcJson<TransactionSearchResult>(await api.transaction.search.$get({ query })),
    placeholderData: keepPreviousData,
    enabled,
  });
}

const EXPORT_PAGE = 200;

/** Everything that matches, page by page. */
export async function fetchAllTransactions(filters: TransactionFilters) {
  const found = new Map<number, TransactionSearchResult["items"][number]>();
  for (let offset = 0; ; offset += EXPORT_PAGE) {
    const query = { ...toQuery(filters), limit: String(EXPORT_PAGE), offset: String(offset) };
    const page = await rpcJson<TransactionSearchResult>(
      await api.transaction.search.$get({ query }),
    );
    for (const item of page.items) found.set(item.id, item);
    if (page.items.length < EXPORT_PAGE) return [...found.values()];
  }
}

const FEED_PAGE = 60;
/** Pages that were asked for before it was their turn, by list and where they start. */
const pagesAhead = new Map<string, Promise<TransactionSearchResult>>();

/** The whole list, loaded as it scrolls into view. */
export function feedOptions(filters: TransactionFilters) {
  const query = toQuery(filters);
  const key = [...queryKey, "feed", query];
  const nameOf = (offset: number) => `${JSON.stringify(query)} ${offset}`;
  const load = async (offset: number) =>
    rpcJson<TransactionSearchResult>(
      await api.transaction.search.$get({
        query: { ...query, limit: String(FEED_PAGE), offset: String(offset) },
      }),
    );
  return infiniteQueryOptions({
    queryKey: key,
    queryFn: async ({ pageParam, client }) => {
      // Loading the list again asks for one page after another. Ask for all of them at once, and
      // let each page pick up its own answer.
      if (pageParam === 0) {
        const pages = client.getQueryData<InfiniteData<TransactionSearchResult>>(key)?.pages ?? [];
        for (let index = 1; index < pages.length; index++) {
          const page = load(index * FEED_PAGE);
          page.catch(() => {}); // Whoever picks it up deals with it.
          pagesAhead.set(nameOf(index * FEED_PAGE), page);
        }
        return load(0);
      }
      const name = nameOf(pageParam);
      const ahead = pagesAhead.get(name);
      pagesAhead.delete(name);
      return ahead ?? load(pageParam);
    },
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
      return last.items.length && loaded < last.total ? loaded : undefined;
    },
  });
}

export function useTransactionFeed(filters: TransactionFilters) {
  return useInfiniteQuery({ ...feedOptions(filters), placeholderData: keepPreviousData });
}

/** Some transactions, or everything that matches a search. */
export type BulkTarget = { ids: number[] } | { filter: TransactionFilters };

export type BulkChange = {
  category_id?: number | null;
  merchant_id?: number | null;
  kind?: TransactionKind;
  apply_to_similar?: boolean;
};

const toTarget = (target: BulkTarget) =>
  "ids" in target
    ? { ids: target.ids }
    : // The API reads filters as text, like in a URL.
      { filter: toQuery(target.filter) as { type?: TransactionFilters["type"]; review?: "true" } };

/** Shows a change straight away; the refetch afterwards puts anything else right. */
function patchCached(queryClient: QueryClient, ids: Set<number>, change: BulkChange) {
  const patch = (page: TransactionSearchResult): TransactionSearchResult => ({
    ...page,
    items: page.items.map((item) =>
      ids.has(item.id)
        ? {
            ...item,
            ...(change.category_id !== undefined && { category_id: change.category_id }),
            ...(change.kind && { kind: change.kind }),
          }
        : item,
    ),
  });
  queryClient.setQueriesData<TransactionSearchResult>(
    { queryKey: [...queryKey, "search"] },
    (data) => data && patch(data),
  );
  queryClient.setQueriesData<InfiniteData<TransactionSearchResult>>(
    { queryKey: [...queryKey, "feed"] },
    (data) => data && { ...data, pages: data.pages.map(patch) },
  );
  for (const id of ids) {
    const { apply_to_similar: _, ...fields } = change;
    queryClient.setQueryData<Transaction>(
      [...queryKey, "one", id],
      (item) => item && { ...item, ...fields },
    );
  }
}

export function useBulkUpdateTransactions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ target, change }: { target: BulkTarget; change: BulkChange }) =>
      rpcJson<{ updated: number; similar: number; previous: TransactionSnapshot[] }>(
        await api.transaction.bulk.$patch({ json: { ...toTarget(target), ...change } }),
      ),
    onMutate: async ({ target, change }) => {
      if (!("ids" in target)) return;
      await queryClient.cancelQueries({ queryKey });
      patchCached(queryClient, new Set(target.ids), change);
    },
    onError: (error) => toastApiError("Those changes weren't saved", error),
    onSettled: (_result, _error, { target, change }) => {
      const refreshed = invalidateMoney(queryClient);
      // The list already shows the other changes, so saying they are saved doesn't wait for it.
      if (!("ids" in target) || change.merchant_id !== undefined) return refreshed;
    },
  });
}

export function useRestoreTransactions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (previous: TransactionSnapshot[]) =>
      rpcJson(
        await api.transaction.bulk.restore.$patch({
          json: {
            previous: previous.map((item) => ({
              ...item,
              reviewed_at: item.reviewed_at == null ? null : String(item.reviewed_at),
            })),
          },
        }),
      ),
    onError: (error) => toastApiError("That couldn't be undone", error),
    onSettled: () => invalidateMoney(queryClient),
  });
}

export function useBulkDeleteTransactions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      target,
      updateBalance = true,
    }: {
      target: BulkTarget;
      updateBalance?: boolean;
    }) =>
      rpcJson<{ deleted: number; skipped: number }>(
        await api.transaction.bulk.delete.$post({
          json: { ...toTarget(target), update_balance: updateBalance },
        }),
      ),
    onError: (error) => toastApiError("They weren't deleted", error),
    onSettled: () => invalidateMoney(queryClient),
  });
}

const LATE_CATEGORIES = [10, 25];

export type ImportRow = { date: string; amount: number; description: string };

export function useImportTransactions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { account_id: number; update_balance: boolean; rows: ImportRow[] }) =>
      rpcJson<{ imported: number; skipped: number; ids: number[] }>(
        await api.transaction.import.$post({ json: input }),
      ),
    onSuccess: () => {
      // Shops nobody knows get their category in the background, a little later.
      for (const seconds of LATE_CATEGORIES) {
        setTimeout(() => void invalidateMoney(queryClient), seconds * 1000);
      }
      return invalidateMoney(queryClient);
    },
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

/** One transaction, kept up to date while it is open. */
export function useTransaction(initial: Transaction) {
  return useQuery({
    queryKey: [...queryKey, "one", initial.id],
    queryFn: async () =>
      rpcJson<Transaction>(
        await api.transaction[":id"].$get({ param: { id: String(initial.id) } }),
      ),
    initialData: initial,
    // Opened from a list that was just loaded; changes refetch it.
    staleTime: 30_000,
    // A list doesn't say where a transfer went.
    initialDataUpdatedAt:
      initial.kind === "transfer" && initial.other_side === undefined ? 0 : undefined,
  });
}

/** Saves the given fields and leaves the rest as they are. */
export function useSaveTransaction(transaction: Transaction) {
  const queryClient = useQueryClient();
  const key = [...queryKey, "one", transaction.id];
  const mutationKey = ["save-transaction", transaction.id];
  // Quick changes wait for each other, and only the last answer is the whole story.
  const isLast = () => queryClient.isMutating({ mutationKey }) <= 1;
  return useMutation({
    mutationKey,
    scope: { id: mutationKey.join("-") },
    mutationFn: async (change: Partial<TransactionInsert>) => {
      const latest = queryClient.getQueryData<Transaction>(key) ?? transaction;
      return rpcJson<Transaction>(
        await api.transaction[":id"].$put({
          param: { id: String(transaction.id) },
          json: toTransactionJson({
            account_id: latest.account_id,
            amount: latest.amount,
            currency: latest.currency,
            description: latest.description,
            timestamp: latest.timestamp,
            ...change,
          }),
        }),
      );
    },
    onMutate: async ({ tag_ids, timestamp, ...change }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const tags = queryClient.getQueryData<Tag[]>(tagsKey);
      const before = queryClient.getQueryData<Transaction>(key);
      if (!before) return undefined;
      const changed: Partial<Transaction> = {
        ...(change as Partial<Transaction>),
        // Days are read from the text, the way the API sends it.
        ...(timestamp && {
          timestamp: new Date(timestamp).toISOString() as unknown as Transaction["timestamp"],
        }),
        ...(tag_ids && { tags: tags?.filter((tag) => tag_ids.includes(tag.id)) ?? before.tags }),
      };
      // Read back, since the cache keeps its own copy of lists such as tags.
      const shown = queryClient.setQueryData<Transaction>(key, { ...before, ...changed });
      return {
        before: { ...before },
        changed: Object.fromEntries(
          Object.keys(changed).map((field) => [field, shown?.[field as keyof Transaction]]),
        ) as Partial<Transaction>,
      };
    },
    onSuccess: (saved) => {
      if (isLast()) queryClient.setQueryData(key, saved);
    },
    onError: (error, _change, shown) => {
      toastApiError("That change wasn't saved", error);
      // Only what this change did: the next one is sent with what is shown here.
      if (!shown) return;
      // A later change to the same field goes back to what was saved, not to this.
      for (const later of queryClient.getMutationCache().findAll({ mutationKey })) {
        const context = later.state.context as typeof shown | undefined;
        if (!context || later.state.status !== "pending") continue;
        for (const field of Object.keys(shown.changed) as (keyof Transaction)[]) {
          if (context.before[field] === shown.changed[field]) {
            Object.assign(context.before, { [field]: shown.before[field] });
          }
        }
      }
      queryClient.setQueryData<Transaction>(key, (now) => {
        if (!now) return now;
        const refused = (Object.keys(shown.changed) as (keyof Transaction)[]).filter(
          (field) => now[field] === shown.changed[field],
        );
        return {
          ...now,
          ...Object.fromEntries(refused.map((field) => [field, shown.before[field]])),
        };
      });
    },
    onSettled: () => {
      // Not waited for, or the next change would be.
      if (isLast()) void invalidateMoney(queryClient);
    },
  });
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
