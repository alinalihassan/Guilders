import type { UpdateUser } from "@guilders/api/types";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { CurrencySelect } from "@/components/common/currency-select";
import { Segmented } from "@/components/common/segmented";
import { SettingsSubsection } from "@/components/settings/settings-subsection";
import { ThemeSelector } from "@/components/settings/theme-selector";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { countryCodeToFlag } from "@/lib/country-flag";
import { clientEnv } from "@/lib/env";
import { useCountries } from "@/lib/queries/useCountries";
import { useDeleteAccount, useUpdateUserSettings, useUser } from "@/lib/queries/useUser";
import { downloadFile } from "@/lib/utils";

export function AccountForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isExporting, setIsExporting] = useState(false);
  const { mutateAsync: deleteAccount } = useDeleteAccount();

  const handleDeleteAccount = async () => {
    try {
      await deleteAccount();
      await router.navigate({ to: "/login", search: {}, replace: true });
      queryClient.clear();
    } catch (error) {
      toast.error("Error deleting account", {
        description: "Please try again.",
      });
      throw error;
    }
  };

  async function handleDownloadData() {
    setIsExporting(true);
    try {
      const res = await api.export.$get();

      if (!res.ok) {
        toast.error("Export failed");
        return;
      }

      const blob = await res.blob();
      downloadFile(blob, "guilders-export.zip");

      toast.success("Your data has been downloaded.");
    } catch {
      toast.error("Failed to download export.");
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <Profile />
      <SettingsSubsection title="Appearance">
        <ThemeSelector />
      </SettingsSubsection>

      <SettingsSubsection
        title="Your data"
        description="Download everything you have in Guilders, including attached files, as a ZIP."
      >
        <Button
          type="button"
          variant="secondary"
          onClick={handleDownloadData}
          pending={isExporting}
        >
          <Download />
          {isExporting ? "Preparing export…" : "Download my data"}
        </Button>
      </SettingsSubsection>

      <SettingsSubsection
        title="Delete account"
        description="Removes your login, accounts and transactions for good. Download your data first if you want to keep it."
      >
        <ConfirmDialog
          title="Delete your account?"
          description="Everything is deleted straight away and can't be brought back."
          action="Delete my account"
          onConfirm={handleDeleteAccount}
        >
          <Button variant="destructive">Delete my account</Button>
        </ConfirmDialog>
      </SettingsSubsection>
    </div>
  );
}

function Profile() {
  const { data: user, isError } = useUser();
  const { data: countries } = useCountries();
  const { mutate } = useUpdateUserSettings();
  const save = (change: UpdateUser) =>
    mutate(change, {
      onSuccess: () => toast.success("Saved", { id: "profile" }),
      onError: () => toast.error("That couldn't be saved", { description: "Please try again." }),
    });

  if (!user) {
    return (
      <SettingsSubsection title="Profile">
        {isError ? (
          <p className="text-destructive text-sm">Your profile couldn't be loaded.</p>
        ) : (
          <Skeleton className="h-[338px] sm:h-[318px]" />
        )}
      </SettingsSubsection>
    );
  }
  const timeFormat = user.timeFormat === "12" ? "12" : "24";
  return (
    <SettingsSubsection title="Profile">
      <div className="grid gap-6">
        <Email key={user.email} current={user.email} />
        <div className="grid gap-2">
          <Label htmlFor="country">Country</Label>
          <Select value={user.country ?? undefined} onValueChange={(country) => save({ country })}>
            <SelectTrigger id="country">
              <SelectValue placeholder="Choose your country" />
            </SelectTrigger>
            <SelectContent>
              {(countries ?? [])
                .toSorted((a, b) => a.name.localeCompare(b.name))
                .map((country) => (
                  <SelectItem key={country.code} value={country.code}>
                    <span className="flex items-center gap-2">
                      <span aria-hidden>{countryCodeToFlag(country.code)}</span>
                      {country.name}
                    </span>
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="currency">Currency</Label>
          <CurrencySelect
            id="currency"
            value={user.currency}
            onChange={(currency) => save({ currency })}
            showName
          />
          <p className="text-muted-foreground text-sm">
            Totals are shown in this currency. Accounts keep their own.
          </p>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm font-medium">Time</span>
          <Segmented
            label="Time"
            value={timeFormat}
            onChange={(next: "12" | "24") => next !== timeFormat && save({ timeFormat: next })}
            options={[
              { value: "24", label: "18:30" },
              { value: "12", label: "6:30 PM" },
            ]}
          />
        </div>
      </div>
    </SettingsSubsection>
  );
}

/** The address you sign in with. A new one only counts once its link is opened. */
function Email({ current }: { current: string }) {
  const [email, setEmail] = useState(current);
  const [isSending, setIsSending] = useState(false);
  const changed = email.trim() !== current;

  return (
    <form
      className="grid gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        setIsSending(true);
        const { error } = await authClient
          .changeEmail({
            newEmail: email.trim(),
            callbackURL: `${clientEnv.VITE_DASHBOARD_URL}/settings/account`,
          })
          .catch(() => ({ error: { message: "Please try again." } }));
        setIsSending(false);
        if (error) {
          toast.error("Your email couldn't be changed", { description: error.message });
        } else {
          toast.success("Check your email", { description: "Open the link in it to confirm." });
        }
      }}
    >
      <Label htmlFor="email">Email</Label>
      <div className="flex gap-2">
        <Input
          id="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          onKeyDown={(event) => event.key === "Escape" && setEmail(current)}
        />
        {changed && (
          <Button type="submit" className="h-10" pending={isSending}>
            {isSending ? "Sending…" : "Change"}
          </Button>
        )}
      </div>
    </form>
  );
}
