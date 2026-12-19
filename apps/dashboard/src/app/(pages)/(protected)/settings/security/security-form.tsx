import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { PasswordInput } from "@/components/common/password-input";
import { SettingsSubsection } from "@/components/settings/settings-subsection";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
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

const securityFormSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  newPassword: z.string().min(8, "Use at least 8 characters"),
});

type SecurityFormValues = z.infer<typeof securityFormSchema>;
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
  const changePassword = useChangePassword();

  const addPasskey = useAddPasskey();
  const renamePasskey = useRenamePasskey();
  const deletePasskey = useDeletePasskey();

  const isMutatingPasskey =
    addPasskey.isPending || renamePasskey.isPending || deletePasskey.isPending;

  const form = useForm<SecurityFormValues>({
    resolver: zodResolver(securityFormSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
    },
  });

  async function onSubmit(data: SecurityFormValues) {
    try {
      await changePassword.mutateAsync(data);
      form.reset();
      toast.success("Password changed", {
        description: "You've been signed out on your other devices.",
      });
    } catch (error) {
      toast.error("Your password wasn't changed", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    }
  }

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
    try {
      await unenrollMFA(password);
      queryClient.invalidateQueries({ queryKey: mfaQueryKey });
      toast.success("Two-factor authentication is off");
    } catch (error) {
      console.error("Error disabling 2FA:", error);
      toast.error("Two-factor authentication is still on", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    }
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
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
            <FormField
              control={form.control}
              name="currentPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Current password</FormLabel>
                  <FormControl>
                    <PasswordInput {...field} autoComplete="current-password" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="newPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>New password</FormLabel>
                  <FormControl>
                    <PasswordInput {...field} autoComplete="new-password" />
                  </FormControl>
                  <FormDescription>At least 8 characters.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? "Changing password" : "Change password"}
            </Button>
          </form>
        </Form>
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
          <Button variant="outline" onClick={handleUnenroll}>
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
                  >
                    <Pencil />
                  </Button>
                  <ConfirmDialog
                    title={`Delete ${passkey.name || "this passkey"}?`}
                    description="You won't be able to sign in with it anymore."
                    action="Delete passkey"
                    onConfirm={() => void handleDeletePasskey(passkey.id)}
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
        <Button variant="outline" onClick={handleAddPasskey} disabled={isMutatingPasskey}>
          Add a passkey
        </Button>
      </SettingsSubsection>
    </div>
  );
}
