import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { AuthCard } from "@/components/auth/auth-card";
import { PasswordInput } from "@/components/common/password-input";
import { SubmitButton } from "@/components/common/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { clientEnv } from "@/lib/env";

export const Route = createFileRoute("/(pages)/(auth-pages)/sign-up/")({
  head: () => ({ meta: [{ title: "Create your account · Guilders" }] }),
  component: Signup,
});

function Signup() {
  const router = useRouter();
  // React empties a form to its defaults after it is sent, also when that fails.
  const [sentEmail, setSentEmail] = useState("");
  const [sentPassword, setSentPassword] = useState("");
  // Until the next page is there.
  const [isLeaving, setIsLeaving] = useState(false);

  const handleSubmit = async (formData: FormData) => {
    const email = formData.get("email")?.toString() ?? "";
    const password = formData.get("password")?.toString() ?? "";
    setSentEmail(email);
    setSentPassword(password);
    if (!email || !password) {
      toast.error("Failed to create account", {
        description: "Email and password are required.",
      });
      return;
    }

    const { error } = await authClient.signUp
      .email({ email, password, name: email.split("@")[0] ?? "User" })
      .catch(() => ({ error: { message: undefined } }));
    if (error) {
      toast.error("Failed to create account", {
        description: error.message || "Please try again.",
      });
      return;
    }

    setIsLeaving(true);
    void router.navigate({ to: "/onboarding" });
  };

  return (
    <AuthCard
      title="Create your account"
      description="See all your money in one place. Free and open source."
    >
      <form className="flex flex-col gap-6" action={handleSubmit}>
        <div className="grid gap-4">
          <div className="grid w-full items-center gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              defaultValue={sentEmail}
              required
            />
          </div>

          <div className="grid w-full items-center gap-1.5">
            <Label htmlFor="password">Password</Label>
            <PasswordInput
              id="password"
              name="password"
              defaultValue={sentPassword}
              required
              minLength={8}
              autoComplete="new-password"
              aria-describedby="password-hint"
            />
            <p id="password-hint" className="text-muted-foreground text-sm">
              At least 8 characters.
            </p>
          </div>

          <SubmitButton
            className="mt-2 w-full"
            pendingText="Creating your account"
            pending={isLeaving}
          >
            Create account
          </SubmitButton>
        </div>

        <p className="text-muted-foreground text-sm">
          By creating an account you agree to the{" "}
          <a
            href={`${clientEnv.VITE_WEBSITE_URL}/terms-of-service`}
            className="text-primary font-medium hover:underline"
          >
            Terms of Service
          </a>{" "}
          and{" "}
          <a
            href={`${clientEnv.VITE_WEBSITE_URL}/privacy-policy`}
            className="text-primary font-medium hover:underline"
          >
            Privacy Policy
          </a>
        </p>

        <div className="text-muted-foreground flex gap-1 text-sm">
          <p>Already have an account?</p>
          <Link to="/login" className="text-primary font-medium hover:underline">
            Sign in
          </Link>
        </div>
      </form>
    </AuthCard>
  );
}
