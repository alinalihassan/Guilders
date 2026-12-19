import { ProviderError } from "../provider-error";
import type {
  Trading212Activity,
  Trading212Dividend,
  Trading212Movement,
  Trading212Order,
  Trading212Position,
  Trading212Summary,
} from "./types";

const BASE_URL = "https://live.trading212.com";
const PAGE_SIZE = 50;

/** How much of the past to read, and how long to wait when Trading 212 asks us to slow down. */
export type HistoryReach = { pages: number; waitMs: number };
/** While someone is waiting. Each list allows 20 requests a minute. */
export const QUICK_LOOK: HistoryReach = { pages: 15, waitMs: 10_000 };
/** In the background: everything, with a limit only against reading forever. */
export const FULL_READ: HistoryReach = { pages: 200, waitMs: 70_000 };
const MAX_RETRIES = 3;
const MIN_WAIT_MS = 500;

export type History<T> = { items: T[]; isComplete: boolean };
export type HistoryQuery = {
  isKnown: (id: string) => boolean;
  /** Also look behind what is known already, because an earlier read stopped halfway. */
  readAll: boolean;
  reach: HistoryReach;
};

export class Trading212Error extends ProviderError {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "Trading212Error";
  }
}

/** The key itself is wrong or was deleted, so trying again won't help. */
export function isRejectedKey(error: unknown): boolean {
  return error instanceof Trading212Error && (error.status === 401 || error.status === 403);
}

function messageFor(status: number): string {
  switch (status) {
    case 401:
      return "Trading 212 doesn't recognise this key. Check that you copied both the key and the secret.";
    case 403:
      return "This key isn't allowed to read your account. Make one with Account data and Portfolio switched on.";
    case 429:
      return "Trading 212 is asking us to slow down. Try again in a minute.";
    default:
      return `Trading 212 isn't answering right now (${status}). Try again later.`;
  }
}

async function get<T>(
  path: string,
  credentials: string,
  waitMs = QUICK_LOOK.waitMs,
  retries = MAX_RETRIES,
): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: {
      Accept: "application/json",
      Authorization: `Basic ${Buffer.from(credentials).toString("base64")}`,
    },
  });
  if (response.ok) return (await response.json()) as T;

  if (response.status === 429 && retries > 0) {
    const resetsAt = Number(response.headers.get("x-ratelimit-reset")) * 1000;
    const wait = resetsAt - Date.now();
    if (wait <= waitMs) {
      await new Promise((resolve) => setTimeout(resolve, Math.max(wait, MIN_WAIT_MS)));
      return get(path, credentials, waitMs, retries - 1);
    }
  }
  throw new Trading212Error(response.status, messageFor(response.status));
}

export function getSummary(credentials: string): Promise<Trading212Summary> {
  return get("/api/v0/equity/account/summary", credentials);
}

export function getPositions(credentials: string): Promise<Trading212Position[]> {
  return get("/api/v0/equity/positions", credentials);
}

/** Newest first, back to the first page that holds nothing new, or to the very start. */
async function getHistory<T>(
  list: "dividends" | "transactions" | "orders",
  credentials: string,
  idOf: (item: T) => string,
  { isKnown, readAll, reach }: HistoryQuery,
): Promise<History<T>> {
  const items: T[] = [];
  let query = `limit=${PAGE_SIZE}`;
  for (let page = 0; page < reach.pages; page++) {
    const data = await get<{ items?: T[]; nextPagePath?: string | null }>(
      `/api/v0/equity/history/${list}?${query}`,
      credentials,
      reach.waitMs,
    );
    const found = (data.items ?? []).filter((item) => !isKnown(idOf(item)));
    items.push(...found);
    // Either a full path or only its query, depending on the list.
    const next = data.nextPagePath?.split("?").at(-1);
    if (!next || !data.items?.length || (!found.length && !readAll)) {
      return { items, isComplete: true };
    }
    query = next;
  }
  return { items, isComplete: false };
}

async function optional<T>(request: Promise<History<T>>): Promise<History<T>> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof Trading212Error && error.status === 403) {
      return { items: [], isComplete: true };
    }
    throw error;
  }
}

/** Purchases and sales, for a key that is allowed to read them. */
export function getOrders(
  credentials: string,
  query: HistoryQuery,
): Promise<History<Trading212Order>> {
  return optional(getHistory("orders", credentials, orderId, query));
}

/**
 * Dividends, interest and deposits. Reading these is an extra permission on the key, so a key
 * without it simply has none.
 */
export async function getActivity(
  credentials: string,
  query: HistoryQuery,
): Promise<{ activity: Trading212Activity; isComplete: boolean }> {
  const [dividends, movements] = await Promise.all([
    optional(getHistory("dividends", credentials, dividendId, query)),
    optional(getHistory("transactions", credentials, movementId, query)),
  ]);
  return {
    activity: { dividends: dividends.items, movements: movements.items },
    isComplete: dividends.isComplete && movements.isComplete,
  };
}

/** An order can be filled in parts, and each part is a trade. */
export function orderId({ order, fill }: Trading212Order): string {
  return fill ? `fill:${fill.id}` : `order:${order.id}`;
}

export function dividendId(item: Trading212Dividend): string {
  return `dividend:${item.reference ?? `${item.ticker}:${item.paidOn}`}`;
}

export function movementId(item: Trading212Movement): string {
  return `movement:${item.reference ?? `${item.type}:${item.dateTime}`}`;
}
