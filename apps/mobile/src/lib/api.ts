import type { App } from "@guilders/api/types";
import { hc } from "hono/client";

import { authClient } from "./auth-client";
import { API_URL } from "./config";
import { toast } from "./toast";

/** Sends the session cookie along, which a phone doesn't do by itself. */
const fetchWithSession: typeof fetch = async (input, init) => {
  const headers = new Headers(init?.headers);
  const cookie = await authClient.getCookie();
  if (cookie) headers.set("Cookie", cookie);
  return fetch(input, { ...init, headers, credentials: "omit" });
};

export const client = hc<App>(API_URL, { fetch: fetchWithSession });

export const api = client.api;

export class ApiError extends Error {
  status: number;
  retryAfterSeconds?: number;

  constructor(message: string, status: number, retryAfterSeconds?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** As much of a response as is read here: React Native's own differs a little from the web's. */
type Answer = Pick<Response, "ok" | "status" | "statusText" | "json" | "headers">;

export async function rpcError(res: Answer): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string; message?: string };
    return body.error ?? body.message ?? (res.statusText || "Unknown error");
  } catch {
    return res.statusText || "Unknown error";
  }
}

function parseRetryAfter(res: Answer): number | undefined {
  const seconds = Number(res.headers.get("Retry-After"));
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : undefined;
}

export async function rpcJson<T>(res: Answer): Promise<T> {
  if (!res.ok) {
    throw new ApiError(await rpcError(res), res.status, parseRetryAfter(res));
  }
  return res.json() as Promise<T>;
}

export function rpcErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === "string" ? error : "Unknown error";
}

/** What to tell someone when a change didn't arrive. */
export function toastApiError(title: string, error: unknown, fallback = "Please try again later") {
  if (error instanceof ApiError && error.status === 429) {
    toast.error(title, {
      description: error.retryAfterSeconds
        ? `Too many requests. Try again in ${error.retryAfterSeconds}s.`
        : "Too many requests. Try again shortly.",
    });
    return;
  }
  // The API words its own refusals for people; anything else gets the general line.
  const said = error instanceof ApiError && error.status < 500 ? error.message : null;
  toast.error(title, { description: said ?? fallback });
}
