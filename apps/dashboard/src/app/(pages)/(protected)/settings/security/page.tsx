import { createFileRoute } from "@tanstack/react-router";

import { SettingsPage } from "@/components/settings/settings-page";

import { SecurityForm } from "./security-form";

export const Route = createFileRoute("/(pages)/(protected)/settings/security/")({
  head: () => ({ meta: [{ title: "Security · Guilders" }] }),
  component: SecurityPage,
});

function SecurityPage() {
  return (
    <SettingsPage title="Security">
      <SecurityForm />
    </SettingsPage>
  );
}
