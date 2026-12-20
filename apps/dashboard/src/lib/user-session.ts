import { clientEnv } from "./env";

/**
 * Who is signed in. Every page asks this, so it goes without the sign-in library, which is only
 * downloaded by what changes something about the login.
 */
export async function getUser(): Promise<Record<string, unknown> | undefined> {
  const response = await fetch(`${clientEnv.VITE_API_URL}/api/auth/get-session`, {
    credentials: "include",
  });
  if (!response.ok) throw new Error("Couldn't load who is signed in");
  const session = (await response.json()) as { user?: Record<string, unknown> } | null;
  return session?.user;
}
