import { expoClient } from "@better-auth/expo/client";
import { inferAdditionalFields, twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";

import { API_URL } from "./config";
import { queryClient } from "./query-client";

// Every request reads the session cookie from the keychain, which is slow: keep a copy in memory.
const memory = new Map<string, string | null>();
const storage = {
  getItem: (key: string) => {
    if (!memory.has(key)) memory.set(key, SecureStore.getItem(key));
    return memory.get(key) ?? null;
  },
  getItemAsync: async (key: string) => {
    if (memory.has(key)) return memory.get(key) ?? null;
    const value = await SecureStore.getItemAsync(key);
    // A write that landed while reading wins.
    if (!memory.has(key)) memory.set(key, value);
    return memory.get(key) ?? null;
  },
  setItem: (key: string, value: string) => {
    memory.set(key, value);
    SecureStore.setItem(key, value);
  },
  setItemAsync: async (key: string, value: string) => {
    memory.set(key, value);
    await SecureStore.setItemAsync(key, value);
  },
};

export const authClient = createAuthClient({
  baseURL: API_URL,
  sessionOptions: { refetchOnWindowFocus: false },
  plugins: [
    expoClient({ scheme: "guilders", storagePrefix: "guilders", storage }),
    twoFactorClient(),
    inferAdditionalFields({
      user: {
        currency: { type: "string", required: false, defaultValue: "EUR" },
        timeFormat: { type: "string", required: false },
        country: { type: "string", required: false },
      },
    }),
  ],
});

export const { useSession } = authClient;

export const UNREACHABLE_MESSAGE = "Guilders couldn't be reached. Check your connection.";

/**
 * Better Auth answers `{ error }` when the server refuses, but throws when the request never
 * arrives. This gives both the same shape.
 */
export function reachable<T>(
  call: Promise<T>,
): Promise<T | { data: null; error: { message: string; status?: number } }> {
  return call.catch(() => ({ data: null, error: { message: UNREACHABLE_MESSAGE } }));
}

export async function signOut(): Promise<void> {
  try {
    await authClient.signOut();
  } catch {
    // Offline: the session ends on the server when it expires.
  } finally {
    queryClient.clear();
  }
}
