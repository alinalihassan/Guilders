import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { BookOpen, Eye, Info, Pencil, ShieldCheck } from "lucide-react";
import { Suspense, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { clientEnv } from "@/lib/env";
import { leaveFor } from "@/lib/leave";

const DISPLAY_ONLY_QUERY_KEYS = new Set(["client_name", "client_uri"]);

const toOAuthQuery = (searchString: string) => {
  const params = new URLSearchParams(searchString);
  for (const key of DISPLAY_ONLY_QUERY_KEYS) {
    params.delete(key);
  }
  return params.toString();
};

const SCOPE_GROUPS = {
  read: {
    label: "Read access",
    icon: Eye,
    capabilities: [
      "View your accounts, transactions, and categories",
      "View net worth and balance history",
      "View exchange rates and available institutions",
    ],
  },
  write: {
    label: "Write access",
    icon: Pencil,
    capabilities: [
      "Create, update, and delete accounts",
      "Create, update, and delete transactions",
      "Create transaction categories",
    ],
  },
} as const;

type ToggleableScope = keyof typeof SCOPE_GROUPS;

function OAuthConsentForm() {
  const searchString = useRouterState({ select: (s) => s.location.searchStr }) ?? "";
  const searchParams = new URLSearchParams(searchString);
  const [answering, setAnswering] = useState<"allow" | "deny" | null>(null);
  const authApiBase = clientEnv.VITE_API_URL;

  const oauthQuery = toOAuthQuery(searchString);
  const clientId = searchParams.get("client_id") ?? "Unknown client";
  const clientName = searchParams.get("client_name");
  const clientUri = searchParams.get("client_uri");
  const scope = searchParams.get("scope") ?? "";
  const requestedScopes = scope.split(/\s+/).filter(Boolean);

  const hasExplicitScopes = requestedScopes.includes("read") || requestedScopes.includes("write");

  const [writeEnabled, setWriteEnabled] = useState(
    hasExplicitScopes ? requestedScopes.includes("write") : true,
  );

  const buildGrantedScopes = (): string | undefined => {
    if (!hasExplicitScopes) return undefined;
    const granted: string[] = [];
    for (const s of requestedScopes) {
      if (s === "write" && !writeEnabled) continue;
      granted.push(s);
    }
    return granted.join(" ");
  };

  const submitConsent = async (accept: boolean) => {
    try {
      setAnswering(accept ? "allow" : "deny");

      const body: Record<string, unknown> = {
        accept,
        oauth_query: oauthQuery,
      };

      const grantedScope = accept ? buildGrantedScopes() : undefined;
      if (grantedScope !== undefined) {
        body.scope = grantedScope;
      }

      const response = await fetch(`${authApiBase}/api/auth/oauth2/consent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });

      const payload = (await response.json().catch(() => ({}))) as
        | { redirect_uri?: string; url?: string; error?: string; message?: string }
        | Record<string, unknown>;

      if (!response.ok) {
        toast.error("Consent failed", {
          description:
            (payload as { message?: string }).message ||
            (payload as { error?: string }).error ||
            "Please try again.",
        });
        return;
      }

      const redirectUrl =
        (payload as { redirect_uri?: string; url?: string }).redirect_uri ||
        (payload as { url?: string }).url;
      if (!redirectUrl) {
        toast.error("Consent failed", {
          description: "Missing redirect URL from authorization server.",
        });
        return;
      }

      await leaveFor(redirectUrl);
    } catch {
      toast.error("Consent failed", {
        description: "Please try again.",
      });
    } finally {
      setAnswering(null);
    }
  };

  const renderScopeGroup = (
    key: ToggleableScope,
    opts: { alwaysOn?: boolean; checked: boolean; onToggle?: (v: boolean) => void },
  ) => {
    const group = SCOPE_GROUPS[key];
    const Icon = group.icon;

    return (
      <div key={key} className="bg-muted/40 rounded-md border p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Icon className="text-primary mt-0.5 h-4 w-4 shrink-0" />
            <span className="text-sm font-medium">{group.label}</span>
          </div>
          {opts.alwaysOn ? (
            <span className="text-muted-foreground shrink-0 text-xs">Required</span>
          ) : (
            <Checkbox
              checked={opts.checked}
              onCheckedChange={(checked) => opts.onToggle?.(checked === true)}
              aria-label={`Toggle ${group.label}`}
            />
          )}
        </div>
        <ul className="text-muted-foreground mt-2.5 grid gap-1.5 pl-6.5 text-sm">
          {group.capabilities.map((cap) => (
            <li key={cap} className="flex items-center gap-2">
              <span className="bg-muted-foreground/50 h-1 w-1 shrink-0 rounded-full" />
              {cap}
            </li>
          ))}
        </ul>
      </div>
    );
  };

  return (
    <div className="w-full max-w-xl px-5 py-16">
      <Card className="rounded-xl shadow-none">
        <CardHeader className="space-y-3">
          <div className="flex flex-col items-center">
            <img src="/assets/logo/logo_filled_rounded.svg" alt="" width={64} height={64} />
          </div>
          <div className="space-y-1 text-center">
            <CardTitle className="text-2xl">Allow access?</CardTitle>
            <CardDescription>
              <span className="text-foreground font-medium">{clientName?.trim() || clientId}</span>{" "}
              is requesting access to your Guilders account.
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {clientUri && (
            <div className="bg-muted/40 rounded-md border p-3">
              <div className="flex items-center gap-2 text-sm">
                <ShieldCheck className="text-primary h-4 w-4" />
                <span className="text-muted-foreground text-xs break-all">{clientUri}</span>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-medium">
              <BookOpen className="h-4 w-4" />
              Permissions
            </div>

            <div className="space-y-3">
              {renderScopeGroup("read", { alwaysOn: true, checked: true })}
              {renderScopeGroup("write", { checked: writeEnabled, onToggle: setWriteEnabled })}
            </div>
          </div>

          <div className="space-y-2">
            {!writeEnabled && (
              <div className="border-primary/20 bg-primary/5 flex items-start gap-2 rounded-md border p-3">
                <Info className="text-primary mt-0.5 h-3.5 w-3.5 shrink-0" />
                <p className="text-primary text-xs font-medium">
                  The app will be able to see your data, but not change it.
                </p>
              </div>
            )}
            <p className="text-muted-foreground text-xs">
              You can revoke this access at any time from your account settings.
            </p>
          </div>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              onClick={() => submitConsent(false)}
              disabled={answering !== null}
              pending={answering === "deny"}
              className="w-full sm:w-auto"
            >
              Deny
            </Button>
            <Button
              onClick={() => submitConsent(true)}
              disabled={answering !== null}
              pending={answering === "allow"}
              className="w-full sm:w-auto"
            >
              {answering === "allow" ? "Allowing" : "Allow access"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function OAuthConsentSkeleton() {
  return (
    <div className="w-full max-w-xl px-5 py-16">
      <Card className="bg-card animate-pulse rounded-xl shadow-none">
        <CardHeader>
          <img
            src="/assets/logo/logo_filled_rounded.svg"
            alt="logo"
            width={64}
            height={64}
            className="mx-auto opacity-30"
          />
          <div className="bg-muted mx-auto h-6 w-64 rounded" />
          <div className="bg-muted mx-auto h-4 w-72 rounded" />
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="bg-muted h-16 rounded" />
          <div className="bg-muted h-24 rounded" />
          <div className="bg-muted h-24 rounded" />
          <div className="bg-muted h-10 rounded" />
        </CardContent>
      </Card>
    </div>
  );
}

export const Route = createFileRoute("/(pages)/(auth-pages)/oauth/consent/")({
  head: () => ({ meta: [{ title: "Allow access · Guilders" }] }),
  component: OAuthConsentPage,
});

function OAuthConsentPage() {
  return (
    <Suspense fallback={<OAuthConsentSkeleton />}>
      <OAuthConsentForm />
    </Suspense>
  );
}
