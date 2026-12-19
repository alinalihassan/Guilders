import { createFileRoute } from "@tanstack/react-router";

import { SettingsPage } from "@/components/settings/settings-page";
import { SettingsSubsection } from "@/components/settings/settings-subsection";

import { ApiKeysSection } from "./api-keys-section";
import { AssistantsSection } from "./assistants-section";
import { WebhooksSection } from "./webhooks-section";

export const Route = createFileRoute("/(pages)/(protected)/settings/developer/")({
  head: () => ({ meta: [{ title: "Developer · Guilders" }] }),
  component: DeveloperPage,
});

function DeveloperPage() {
  return (
    <SettingsPage
      title="Developer"
      description={
        <>
          Use your data in scripts, other apps and AI assistants.{" "}
          <a
            href="https://docs.guilders.app"
            target="_blank"
            rel="noreferrer"
            className="text-foreground underline underline-offset-4"
          >
            Read the documentation
          </a>
        </>
      }
    >
      <SettingsSubsection
        title="AI assistants"
        description="Add this address to Claude, Cursor or another assistant that supports MCP. It asks you to sign in, and you decide what it may do."
      >
        <AssistantsSection />
      </SettingsSubsection>
      <SettingsSubsection
        title="API keys"
        description="Anyone with a key can read and change your data. A new key is shown once, so save it somewhere safe."
      >
        <ApiKeysSection />
      </SettingsSubsection>
      <SettingsSubsection
        title="Webhooks"
        description="Get a signed POST request whenever your accounts, transactions or categories change."
      >
        <WebhooksSection />
      </SettingsSubsection>
    </SettingsPage>
  );
}
