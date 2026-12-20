import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { type ComponentProps, startTransition, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";

import { AuthCard } from "@/components/auth/auth-card";
import { FormMessage, type Message } from "@/components/common/form-message";
import { PasswordInput } from "@/components/common/password-input";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { pageAfterLogin } from "@/lib/leave";

function LoginForm({
  search,
}: {
  search: { redirect?: string; message?: string; error?: string; success?: string };
}) {
  const router = useRouter();
  // Signed in, and on the way to the next page. Never set back, so nothing can be pressed again.
  const [isLeaving, setIsLeaving] = useState(false);
  const [isSigningInWithPasskey, setIsSigningInWithPasskey] = useState(false);
  const [requiresTwoFactor, setRequiresTwoFactor] = useState(false);
  const [twoFactorMethod, setTwoFactorMethod] = useState<"totp" | "backup">("totp");
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [isVerifyingTwoFactor, setIsVerifyingTwoFactor] = useState(false);
  // React empties a form to its defaults after it is sent, also when that fails.
  const [sentEmail, setSentEmail] = useState("");
  const [sentPassword, setSentPassword] = useState("");
  const passwordRef = useRef<HTMLInputElement>(null);
  const [refusals, setRefusals] = useState(0);

  useEffect(() => {
    // So the right password can be typed straight over the wrong one.
    if (refusals) passwordRef.current?.select();
  }, [refusals]);

  useEffect(() => {
    // Clear persisted UI state to prevent leaking between users if session expires
    localStorage.removeItem("guilders-dashboard-ui");
  }, []);

  useEffect(() => {
    // Downloaded while someone types, so Home is there as soon as they are in.
    for (const id of ["/(pages)/(protected)", "/(pages)/(protected)/"] as const) {
      void router.loadRouteChunk(router.routesById[id])?.catch(() => {});
    }
  }, [router]);

  const message: Message | null = search.error
    ? { error: search.error }
    : search.success
      ? { success: search.success }
      : search.message
        ? { message: search.message }
        : null;

  const leave = () => {
    setIsLeaving(true);
    void router.navigate({ href: pageAfterLogin(search.redirect) });
  };

  const handleSubmit = async (formData: FormData) => {
    try {
      const submittedEmail = formData.get("email")?.toString() ?? "";
      const submittedPassword = formData.get("password")?.toString() ?? "";
      const normalizedEmail = submittedEmail.trim();
      if (!normalizedEmail || !submittedPassword) {
        toast.error("Failed to sign in", {
          description: "Email and password are required.",
        });
        return;
      }
      setSentEmail(normalizedEmail);
      setSentPassword(submittedPassword);

      const { data, error } = await authClient.signIn.email({
        email: normalizedEmail,
        password: submittedPassword,
      });
      if (error) {
        toast.error("Failed to sign in", {
          description: error.message || "Please try again.",
        });
        // Together with the form being emptied, which would undo it.
        startTransition(() => setRefusals((count) => count + 1));
        return;
      }

      if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) {
        setRequiresTwoFactor(true);
        setTwoFactorMethod("totp");
        setTwoFactorCode("");
        return;
      }

      leave();
    } catch {
      toast.error("Failed to sign in", {
        description: "Please try again.",
      });
    }
  };

  const handleVerifyTwoFactor = async () => {
    const normalizedCode = twoFactorMethod === "totp" ? twoFactorCode : twoFactorCode.trim();
    if (!normalizedCode || (twoFactorMethod === "totp" && normalizedCode.length < 6)) {
      toast.error(
        twoFactorMethod === "totp" ? "Invalid verification code" : "Invalid backup code",
        {
          description:
            twoFactorMethod === "totp"
              ? "Enter the 6-digit code from your authenticator app."
              : "Enter one of your backup codes.",
        },
      );
      return;
    }
    try {
      setIsVerifyingTwoFactor(true);
      const { error } =
        twoFactorMethod === "totp"
          ? await authClient.twoFactor.verifyTotp({ code: normalizedCode })
          : await authClient.twoFactor.verifyBackupCode({ code: normalizedCode });
      if (error) {
        toast.error(
          twoFactorMethod === "totp" ? "Invalid verification code" : "Invalid backup code",
          {
            description: error.message || "Please try again.",
          },
        );
        return;
      }
      leave();
    } catch {
      toast.error("Failed to verify code", {
        description: "Please try again.",
      });
    } finally {
      setIsVerifyingTwoFactor(false);
    }
  };

  const handlePasskeySignIn = async () => {
    try {
      setIsSigningInWithPasskey(true);
      const { data, error } = await authClient.signIn.passkey({ autoFill: false });
      if (error) {
        toast.error("Passkey sign-in failed", {
          description: error.message || "Please try again.",
        });
        return;
      }
      if (data) {
        leave();
      }
    } catch (error) {
      toast.error("Passkey sign-in failed", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setIsSigningInWithPasskey(false);
    }
  };

  return (
    <AuthCard
      title={requiresTwoFactor ? "Check it's you" : "Welcome back"}
      description={
        requiresTwoFactor
          ? twoFactorMethod === "totp"
            ? "Enter the 6-digit code from your authenticator app."
            : "Enter one of the backup codes you saved."
          : undefined
      }
    >
      <form className="flex flex-col gap-6" action={handleSubmit}>
        <div className="grid gap-4">
          {requiresTwoFactor ? (
            <div className="contents" key="two-factor-step">
              <div className="grid w-full items-center gap-1.5">
                <Label htmlFor="twoFactorCode">
                  {twoFactorMethod === "totp" ? "Authenticator code" : "Backup code"}
                </Label>
                <Input
                  id="twoFactorCode"
                  name="twoFactorCode"
                  placeholder={twoFactorMethod === "totp" ? "123456" : "Enter backup code"}
                  inputMode={twoFactorMethod === "totp" ? "numeric" : "text"}
                  autoComplete={twoFactorMethod === "totp" ? "one-time-code" : "off"}
                  value={twoFactorCode}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void handleVerifyTwoFactor();
                    }
                  }}
                  onChange={(event) => {
                    const value = event.target.value;
                    setTwoFactorCode(
                      twoFactorMethod === "totp" ? value.replace(/\D/g, "").slice(0, 6) : value,
                    );
                  }}
                  required
                />
              </div>
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0 text-xs"
                  disabled={isVerifyingTwoFactor || isLeaving}
                  onClick={() => {
                    setTwoFactorMethod(twoFactorMethod === "totp" ? "backup" : "totp");
                    setTwoFactorCode("");
                  }}
                >
                  {twoFactorMethod === "totp"
                    ? "Use a backup code instead"
                    : "Use authenticator code instead"}
                </Button>
              </div>
              <Button
                type="button"
                className="mt-2 w-full"
                onClick={handleVerifyTwoFactor}
                pending={isVerifyingTwoFactor || isLeaving}
              >
                {isVerifyingTwoFactor || isLeaving
                  ? "Checking"
                  : twoFactorMethod === "totp"
                    ? "Verify code"
                    : "Verify backup code"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={isVerifyingTwoFactor || isLeaving}
                onClick={() => {
                  setRequiresTwoFactor(false);
                  setTwoFactorMethod("totp");
                  setTwoFactorCode("");
                }}
              >
                Back to sign in
              </Button>
            </div>
          ) : (
            <div className="contents" key="password-step">
              <div className="grid w-full items-center gap-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username webauthn"
                  defaultValue={sentEmail}
                  required
                />
              </div>

              <div className="grid w-full items-center gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link
                    className="text-muted-foreground hover:text-foreground text-xs leading-[14px]"
                    to="/forgot-password"
                  >
                    Forgot your password?
                  </Link>
                </div>
                <PasswordInput
                  id="password"
                  name="password"
                  required
                  autoComplete="current-password webauthn"
                  ref={passwordRef}
                  defaultValue={sentPassword}
                />
              </div>

              <SubmitButton
                className="mt-2 w-full"
                pendingText="Signing in"
                pending={isLeaving}
                disabled={isSigningInWithPasskey}
              >
                Sign in
              </SubmitButton>
              <OtherWayIn
                onClick={handlePasskeySignIn}
                pending={isSigningInWithPasskey}
                disabled={isLeaving}
              >
                {isSigningInWithPasskey ? "Waiting for your passkey" : "Sign in with a passkey"}
              </OtherWayIn>
            </div>
          )}
        </div>

        {message && <FormMessage message={message} />}

        <div className="text-muted-foreground flex gap-1 text-sm">
          <p>New here?</p>
          <Link to="/sign-up" className="text-primary font-medium hover:underline">
            Create an account
          </Link>
        </div>
      </form>
    </AuthCard>
  );
}

/** Waits while the form is being sent. */
function OtherWayIn({ disabled, ...props }: ComponentProps<typeof Button>) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="button"
      variant="outline"
      className="w-full"
      disabled={disabled || pending}
      {...props}
    />
  );
}

interface LoginSearch {
  redirect?: string;
  message?: string;
  error?: string;
  success?: string;
}

export const Route = createFileRoute("/(pages)/(auth-pages)/login/")({
  head: () => ({ meta: [{ title: "Sign in · Guilders" }] }),
  component: Login,
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    redirect: (search.redirect as string | undefined) ?? undefined,
    message: (search.message as string | undefined) ?? undefined,
    error: (search.error as string | undefined) ?? undefined,
    success: (search.success as string | undefined) ?? undefined,
  }),
});

function Login() {
  const search = Route.useSearch();
  return <LoginForm search={search} />;
}
