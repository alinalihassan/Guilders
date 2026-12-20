import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { AuthCard } from "@/components/auth/auth-card";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { clientEnv } from "@/lib/env";

export const Route = createFileRoute("/(pages)/(auth-pages)/forgot-password/")({
  head: () => ({ meta: [{ title: "Reset your password · Guilders" }] }),
  component: ForgotPassword,
});

function ForgotPassword() {
  // React empties a form to its defaults after it is sent, also when that fails.
  const [sentEmail, setSentEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);

  const handleSubmit = async (formData: FormData) => {
    const email = formData.get("email")?.toString() ?? "";
    setSentEmail(email);
    if (!email) {
      toast.error("Email is required");
      return;
    }

    const { error } = await authClient
      .requestPasswordReset({ email, redirectTo: `${clientEnv.VITE_DASHBOARD_URL}/recovery` })
      .catch(() => ({ error: { message: undefined } }));
    if (error) {
      toast.error("Failed to send reset link", {
        description: error.message || "Please try again.",
      });
      return;
    }

    setSentTo(email);
  };

  if (sentTo) {
    return (
      <AuthCard
        title="Check your email"
        description={`If there's an account for ${sentTo}, a link to choose a new password is on its way.`}
      >
        <div className="flex flex-col gap-3">
          <Button asChild>
            <Link to="/login">Back to sign in</Link>
          </Button>
          <Button variant="ghost" onClick={() => setSentTo(null)}>
            Use another email address
          </Button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Reset your password" description="We'll email you a link to choose a new one.">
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

          <SubmitButton className="mt-2 w-full" pendingText="Sending">
            Send the link
          </SubmitButton>
        </div>

        <div className="text-muted-foreground flex gap-1 text-sm">
          <p>Remembered it?</p>
          <Link to="/login" className="text-primary font-medium hover:underline">
            Sign in
          </Link>
        </div>
      </form>
    </AuthCard>
  );
}
