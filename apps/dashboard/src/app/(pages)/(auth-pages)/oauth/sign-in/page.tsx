import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { KeyRound, ShieldCheck } from "lucide-react";
import { Suspense, startTransition, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { PasswordInput } from "@/components/common/password-input";
import { SubmitButton } from "@/components/common/submit-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { clientEnv } from "@/lib/env";

const DISPLAY_ONLY_QUERY_KEYS = new Set(["client_name", "client_uri"]);

const SCOPE_LABELS: Record<string, string> = {
  openid: "Verify your identity",
  read: "Read your financial data",
  write: "Create accounts and transactions",
};

const toOAuthQuery = (searchString: string) => {
  const params = new URLSearchParams(searchString);
  for (const key of DISPLAY_ONLY_QUERY_KEYS) {
    params.delete(key);
  }
  return params.toString();
};

function OAuthSignInForm() {
  const searchString = useRouterState({ select: (s) => s.location.searchStr }) ?? "";
  const searchParams = new URLSearchParams(searchString);
  const [isLoading, setIsLoading] = useState(false);
  // React empties a form to its defaults after it is sent, also when that fails.
  const [sentEmail, setSentEmail] = useState("");
  const [sentPassword, setSentPassword] = useState("");
  const passwordRef = useRef<HTMLInputElement>(null);
  const [refusals, setRefusals] = useState(0);

  useEffect(() => {
    // So the right password can be typed straight over the wrong one.
    if (refusals) passwordRef.current?.select();
  }, [refusals]);

  const oauthQuery = toOAuthQuery(searchString);
  const clientId = searchParams.get("client_id");
  const clientName = searchParams.get("client_name");
  const clientUri = searchParams.get("client_uri");
  const scope = searchParams.get("scope");
  const scopeList = scope?.split(/\s+/).filter(Boolean).slice(0, 6) ?? [];
  const authorizeUrl = `${clientEnv.VITE_API_URL}/api/auth/oauth2/authorize${oauthQuery ? `?${oauthQuery}` : ""}`;

  const handleSubmit = async (formData: FormData) => {
    try {
      setIsLoading(true);
      const email = formData.get("email")?.toString() ?? "";
      const password = formData.get("password")?.toString() ?? "";
      setSentEmail(email);
      setSentPassword(password);
      if (!email || !password) {
        toast.error("Sign-in failed", {
          description: "Email and password are required.",
        });
        return;
      }

      const { error } = await authClient.signIn.email({
        email,
        password,
      });
      if (error) {
        toast.error("Sign-in failed", {
          description: error.message || "Please try again.",
        });
        // Together with the form being emptied, which would undo it.
        startTransition(() => setRefusals((count) => count + 1));
        return;
      }

      window.location.href = authorizeUrl;
    } catch {
      toast.error("Sign-in failed", {
        description: "Please try again.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-sm px-5 py-16">
      <Card className="rounded-xl shadow-none">
        <CardHeader className="space-y-3 pb-3">
          <div className="flex flex-col items-center">
            <img src="/assets/logo/logo_filled_rounded.svg" alt="" width={64} height={64} />
          </div>
          <div className="space-y-1 text-center">
            <CardTitle className="text-2xl">MCP Sign In</CardTitle>
            <CardDescription>Sign in to continue OAuth authorization</CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {(clientId || scopeList.length > 0) && (
            <div className="bg-muted/40 rounded-md border p-3">
              <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                <ShieldCheck className="text-primary h-4 w-4" />
                Authorization details
              </div>
              {clientId && (
                <div className="text-muted-foreground text-xs">
                  Client:{" "}
                  <span className="text-foreground font-medium">
                    {clientName?.trim() || clientId}
                  </span>
                </div>
              )}
              {clientUri && (
                <div className="text-muted-foreground mt-1 text-xs">
                  Origin: <span className="text-foreground break-all">{clientUri}</span>
                </div>
              )}
              {scopeList.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {scopeList.map((item) => (
                    <Badge key={item} variant="secondary" className="rounded-md">
                      {SCOPE_LABELS[item] ?? item}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}

          <form className="flex flex-col gap-4" action={handleSubmit}>
            <div className="grid gap-4">
              <div className="grid w-full items-center gap-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="john@doe.com"
                  autoComplete="username"
                  defaultValue={sentEmail}
                  required
                />
              </div>
              <div className="grid w-full items-center gap-1.5">
                <Label htmlFor="password">Password</Label>
                <PasswordInput
                  id="password"
                  name="password"
                  placeholder="********"
                  required
                  autoComplete="current-password"
                  ref={passwordRef}
                  defaultValue={sentPassword}
                />
              </div>
              <SubmitButton
                className="mt-2 w-full"
                pendingText="Signing In..."
                disabled={isLoading}
              >
                Continue
              </SubmitButton>
            </div>

            <div className="bg-muted/40 text-muted-foreground rounded-md border p-3 text-xs">
              <div className="text-foreground mb-1 flex items-center gap-2 font-medium">
                <KeyRound className="h-3.5 w-3.5" />
                Secure redirect
              </div>
              You will be redirected back to the requesting application after sign in.
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function OAuthSignInPage() {
  const searchString = useRouterState({ select: (s) => s.location.searchStr }) ?? "";
  const query = toOAuthQuery(searchString);
  const authorizeUrl = `${clientEnv.VITE_API_URL}/api/auth/oauth2/authorize${query ? `?${query}` : ""}`;

  useEffect(() => {
    // If user already has a session cookie, Better Auth will immediately continue OAuth.
    void (async () => {
      try {
        const response = await fetch(`${clientEnv.VITE_API_URL}/api/auth/get-session`, {
          credentials: "include",
          cache: "no-store",
        });
        if (!response.ok) return;
        const payload = (await response.json()) as { user?: { id: string } | null } | null;
        if (payload?.user?.id) {
          window.location.href = authorizeUrl;
        }
      } catch {
        // Keep user on sign-in form if session check fails.
      }
    })();
  }, [authorizeUrl]);

  return <OAuthSignInForm />;
}

function OAuthSignInSkeleton() {
  return (
    <div className="w-full max-w-sm px-5 py-16">
      <Card className="bg-card animate-pulse rounded-xl shadow-none">
        <CardHeader className="pb-3">
          <img
            src="/assets/logo/logo_filled_rounded.svg"
            alt="logo"
            width={64}
            height={64}
            className="mx-auto opacity-30"
          />
          <div className="bg-muted mx-auto h-6 w-36 rounded" />
          <div className="bg-muted mx-auto h-4 w-56 rounded" />
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="bg-muted h-16 rounded" />
          <div className="bg-muted h-10 rounded" />
          <div className="bg-muted h-10 rounded" />
          <div className="bg-muted h-10 rounded" />
        </CardContent>
      </Card>
    </div>
  );
}

export const Route = createFileRoute("/(pages)/(auth-pages)/oauth/sign-in/")({
  head: () => ({ meta: [{ title: "Sign in · Guilders" }] }),
  component: OAuthSignIn,
});

function OAuthSignIn() {
  return (
    <Suspense fallback={<OAuthSignInSkeleton />}>
      <OAuthSignInPage />
    </Suspense>
  );
}
