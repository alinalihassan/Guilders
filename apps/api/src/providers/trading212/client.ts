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
/** More than anyone needs, and well inside the 20 requests a minute each list allows. */
const MAX_PAGES = 15;
const LONGEST_WAIT_MS = 10_000;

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

async function get<T>(path: string, credentials: string, retry = true): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: {
      Accept: "application/json",
      Authorization: `Basic ${Buffer.from(credentials).toString("base64")}`,
    },
  });
  if (response.ok) return (await response.json()) as T;

  if (response.status === 429 && retry) {
    const resetsAt = Number(response.headers.get("x-ratelimit-reset")) * 1000;
    const wait = resetsAt - Date.now();
    if (wait > 0 && wait <= LONGEST_WAIT_MS) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      return get(path, credentials, false);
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

/** Newest first, back to the first page that holds nothing new. */
async function getHistory<T>(
  list: "dividends" | "transactions" | "orders",
  credentials: string,
  isKnown: (item: T) => boolean,
): Promise<T[]> {
  const items: T[] = [];
  let query = `limit=${PAGE_SIZE}`;
  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await get<{ items?: T[]; nextPagePath?: string | null }>(
      `/api/v0/equity/history/${list}?${query}`,
      credentials,
    );
    const found = (data.items ?? []).filter((item) => !isKnown(item));
    items.push(...found);
    // Either a full path or only its query, depending on the list.
    const next = data.nextPagePath?.split("?").at(-1);
    if (!next || !found.length) break;
    query = next;
  }
  return items;
}

async function optional<T>(request: Promise<T[]>): Promise<T[]> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof Trading212Error && error.status === 403) return [];
    throw error;
  }
}

/** Purchases and sales, for a key that is allowed to read them. */
export function getOrders(
  credentials: string,
  isKnown: (id: string) => boolean,
): Promise<Trading212Order[]> {
  return optional(
    getHistory<Trading212Order>("orders", credentials, (item) => isKnown(orderId(item))),
  );
}

/**
 * Dividends, interest and deposits. Reading these is an extra permission on the key, so a key
 * without it simply has none.
 */
export async function getActivity(
  credentials: string,
  isKnown: (id: string) => boolean,
): Promise<Trading212Activity> {
  const [dividends, movements] = await Promise.all([
    optional(
      getHistory<Trading212Dividend>("dividends", credentials, (item) => isKnown(dividendId(item))),
    ),
    optional(
      getHistory<Trading212Movement>("transactions", credentials, (item) =>
        isKnown(movementId(item)),
      ),
    ),
  ]);
  return { dividends, movements };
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
