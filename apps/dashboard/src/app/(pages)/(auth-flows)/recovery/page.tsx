import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { AuthCard } from "@/components/auth/auth-card";
import { PasswordInput } from "@/components/common/password-input";
import { SubmitButton } from "@/components/common/submit-button";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/(pages)/(auth-flows)/recovery/")({
  head: () => ({ meta: [{ title: "Choose a new password · Guilders" }] }),
  component: RecoveryPage,
});

function RecoveryPage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (formData: FormData) => {
    try {
      setIsLoading(true);
      const password = formData.get("password")?.toString();
      if (!password) return;

      const token = new URLSearchParams(window.location.search).get("token");
      if (!token) {
        toast.error("Invalid reset link", {
          description: "Please request a new password reset email.",
        });
        return;
      }

      const { error } = await authClient.resetPassword({
        token,
        newPassword: password,
      });
      if (error) {
        toast.error("Failed to update password", {
          description: error.message || "Please try again.",
        });
        return;
      }

      toast.success("Password updated", {
        description: "You can now sign in with your new password.",
      });
      router.navigate({
        to: "/login",
        search: { redirect: "", message: "", error: "", success: "" },
        replace: true,
      });
    } catch {
      toast.error("Failed to update password", {
        description: "Please try again.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthCard title="Choose a new password">
      <form className="flex flex-col gap-6" action={handleSubmit}>
        <div className="grid gap-4">
          <div className="grid w-full items-center gap-1.5">
            <Label htmlFor="password">New password</Label>
            <PasswordInput
              id="password"
              name="password"
              minLength={8}
              autoComplete="new-password"
              required
              disabled={isLoading}
            />
          </div>

          <SubmitButton className="mt-2 w-full" pendingText="Saving" disabled={isLoading}>
            Save and sign in
          </SubmitButton>
        </div>
      </form>
    </AuthCard>
  );
}
