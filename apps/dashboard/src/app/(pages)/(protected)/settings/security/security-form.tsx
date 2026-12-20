import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { PasswordInput } from "@/components/common/password-input";
import { SettingsSubsection } from "@/components/settings/settings-subsection";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useDialog } from "@/hooks/useDialog";
import {
  mfaQueryKey,
  useAddPasskey,
  useChangePassword,
  useDeletePasskey,
  useMFAStatus,
  usePasskeys,
  useRenamePasskey,
} from "@/lib/queries/useSecurity";
import { useSecurityStore } from "@/lib/store/securityStore";

type PromptConfig = {
  title: string;
  description: string;
  placeholder: string;
  defaultValue?: string;
  confirmText?: string;
  cancelText?: string;
  inputType?: "text" | "password";
  validate?: (value: string) => string | null;
};

export function SecurityForm() {
  const { data: hasMFA, isLoading: isLoadingMFA } = useMFAStatus();
  const { data: passkeys = [], isLoading: isLoadingPasskeys } = usePasskeys();
  const { unenrollMFA } = useSecurityStore();
  const queryClient = useQueryClient();
  const { open: openMFADialog } = useDialog("mfa");
  const { open: openInputPrompt } = useDialog("inputPrompt");
  const [isTurningOff, setIsTurningOff] = useState(false);

  const addPasskey = useAddPasskey();
  const renamePasskey = useRenamePasskey();
  const deletePasskey = useDeletePasskey();

  const isMutatingPasskey =
    addPasskey.isPending || renamePasskey.isPending || deletePasskey.isPending;

  const openPrompt = (config: PromptConfig) =>
    new Promise<string | null>((resolve) => {
      openInputPrompt({
        ...config,
        onConfirm: (value) => resolve(value),
        onCancel: () => resolve(null),
      });
    });

  const handleUnenroll = async () => {
    const password = await openPrompt({
      title: "Turn off two-factor authentication",
      description: "Enter your password to confirm.",
      placeholder: "Current password",
      inputType: "password",
      confirmText: "Turn off",
      validate: (value) => (!value ? "Current password is required." : null),
    });
    if (!password) return;
    setIsTurningOff(true);
    try {
      await unenrollMFA(password);
      await queryClient.invalidateQueries({ queryKey: mfaQueryKey });
      toast.success("Two-factor authentication is off");
    } catch (error) {
      console.error("Error disabling 2FA:", error);
      toast.error("Two-factor authentication is still on", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    }
    setIsTurningOff(false);
  };

  const handleAddPasskey = async () => {
    try {
      await addPasskey.mutateAsync();
      toast.success("Passkey added");
    } catch (error) {
      toast.error("Failed to add passkey", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    }
  };

  const handleRenamePasskey = async (id: string, currentName?: string) => {
    const name = await openPrompt({
      title: "Rename passkey",
      description: "Enter a new name for this passkey.",
      placeholder: "Passkey name",
      defaultValue: currentName ?? "",
      confirmText: "Rename",
      validate: (value) => (!value.trim() ? "Passkey name is required." : null),
    });
    const normalizedName = name?.trim();
    const normalizedCurrentName = currentName?.trim();
    if (!normalizedName || normalizedName === normalizedCurrentName) return;
    try {
      await renamePasskey.mutateAsync({ id, name: normalizedName });
      toast.success("Passkey renamed");
    } catch (error) {
      toast.error("Failed to rename passkey", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    }
  };

  const handleDeletePasskey = async (id: string) => {
    try {
      await deletePasskey.mutateAsync(id);
      toast.success("Passkey deleted");
    } catch (error) {
      toast.error("Failed to delete passkey", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    }
  };

  return (
    <div className="space-y-6">
      <SettingsSubsection title="Password">
        <PasswordForm />
      </SettingsSubsection>

      <SettingsSubsection
        title="Two-factor authentication"
        description={
          hasMFA
            ? "On. Signing in also needs a code from your authenticator app."
            : "Ask for a code from an authenticator app as well as your password."
        }
      >
        {hasMFA ? (
          <Button variant="outline" pending={isTurningOff} onClick={handleUnenroll}>
            Turn off
          </Button>
        ) : (
          <Button variant="outline" onClick={() => openMFADialog()} disabled={isLoadingMFA}>
            Turn on
          </Button>
        )}
      </SettingsSubsection>

      <SettingsSubsection
        title="Passkeys"
        description="Sign in with your fingerprint, face or security key instead of a password."
      >
        {isLoadingPasskeys ? (
          <Skeleton className="mb-4 h-10" />
        ) : (
          passkeys.length > 0 && (
            <ul className="mb-4 divide-y">
              {passkeys.map((passkey) => (
                <li key={passkey.id} className="flex items-center gap-1 py-2">
                  <p className="min-w-0 flex-1 truncate text-sm font-medium">
                    {passkey.name || "Unnamed passkey"}
                  </p>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Rename passkey"
                    onClick={() => handleRenamePasskey(passkey.id, passkey.name)}
                    disabled={isMutatingPasskey}
                    pending={renamePasskey.isPending && renamePasskey.variables.id === passkey.id}
                  >
                    <Pencil />
                  </Button>
                  <ConfirmDialog
                    title={`Delete ${passkey.name || "this passkey"}?`}
                    description="You won't be able to sign in with it anymore."
                    action="Delete passkey"
                    onConfirm={() => handleDeletePasskey(passkey.id)}
                  >
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Delete passkey"
                      disabled={isMutatingPasskey}
                    >
                      <Trash2 />
                    </Button>
                  </ConfirmDialog>
                </li>
              ))}
            </ul>
          )
        )}
        <Button
          variant="outline"
          onClick={handleAddPasskey}
          disabled={isMutatingPasskey}
          pending={addPasskey.isPending}
        >
          Add a passkey
        </Button>
      </SettingsSubsection>
    </div>
  );
}

function PasswordForm() {
  const { mutate: change, isPending } = useChangePassword();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [tried, setTried] = useState(false);
  const currentError = tried && !currentPassword ? "Enter your current password" : undefined;
  const newError = tried && newPassword.length < 8 ? "Use at least 8 characters" : undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (!currentPassword || newPassword.length < 8 || isPending) return;
    change(
      { currentPassword, newPassword },
      {
        onSuccess: () => {
          setCurrentPassword("");
          setNewPassword("");
          setTried(false);
          toast.success("Password changed", {
            description: "You've been signed out on your other devices.",
          });
        },
        onError: (error) =>
          toast.error("Your password wasn't changed", {
            description: error.message || "Please try again.",
          }),
      },
    );
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="current-password">Current password</Label>
        <PasswordInput
          id="current-password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          autoComplete="current-password"
          aria-invalid={!!currentError}
          aria-describedby={currentError && "current-password-error"}
        />
        {currentError && (
          <p id="current-password-error" className="text-destructive text-sm font-medium">
            {currentError}
          </p>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="new-password">New password</Label>
        <PasswordInput
          id="new-password"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          autoComplete="new-password"
          aria-invalid={!!newError}
          aria-describedby="new-password-hint"
        />
        <p
          id="new-password-hint"
          className={
            newError ? "text-destructive text-sm font-medium" : "text-muted-foreground text-sm"
          }
        >
          {newError ?? "At least 8 characters."}
        </p>
      </div>
      <Button type="submit" pending={isPending}>
        {isPending ? "Changing password" : "Change password"}
      </Button>
    </form>
  );
}
