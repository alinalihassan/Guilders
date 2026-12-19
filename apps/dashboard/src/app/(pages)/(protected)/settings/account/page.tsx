import { createFileRoute } from "@tanstack/react-router";

import { SettingsPage } from "@/components/settings/settings-page";

import { AccountForm } from "./account-form";

export const Route = createFileRoute("/(pages)/(protected)/settings/account/")({
  head: () => ({ meta: [{ title: "Account settings · Guilders" }] }),
  component: AccountPage,
});

function AccountPage() {
  return (
    <SettingsPage title="Account">
      <AccountForm />
    </SettingsPage>
  );
}
