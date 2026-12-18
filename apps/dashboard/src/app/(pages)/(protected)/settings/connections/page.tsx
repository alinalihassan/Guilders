import { createFileRoute } from "@tanstack/react-router";
import { FileUp, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { ErrorState } from "@/components/common/empty-state";
import { Panel } from "@/components/common/panel";
import { SettingsPage } from "@/components/settings/settings-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useDialog } from "@/hooks/useDialog";
import { useConnectApiKey, useDeregisterConnection } from "@/lib/queries/useConnections";
import { useProviderConnections } from "@/lib/queries/useProviderConnections";
import { useProviders } from "@/lib/queries/useProviders";

export const Route = createFileRoute("/(pages)/(protected)/settings/connections/")({
  head: () => ({ meta: [{ title: "Connections · Guilders" }] }),
  component: ConnectionsPage,
});

const LUNCH_FLOW = "LunchFlow";

function ConnectionsPage() {
  const connections = useProviderConnections();
  const providers = useProviders();
  const deregister = useDeregisterConnection();
  const { open: openImport } = useDialog("import");

  const isLoading = connections.isLoading || providers.isLoading;
  const isError = connections.isError || providers.isError;
  const lunchFlow = providers.data?.find((provider) => provider.name === LUNCH_FLOW);
  const hasLunchFlow = connections.data?.some((item) => item.provider_id === lunchFlow?.id);
  const providerOf = (id: number) => providers.data?.find((provider) => provider.id === id);

  return (
    <SettingsPage title="Connections" description="Where your transactions come from.">
      {isLoading ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : isError ? (
        <ErrorState
          what="your connections"
          onRetry={() => {
            void connections.refetch();
            void providers.refetch();
          }}
        />
      ) : (
        <>
          {!!connections.data?.length && (
            <Panel title="Connected">
              <ul className="divide-y">
                {connections.data.map((connection) => {
                  const provider = providerOf(connection.provider_id);
                  const name = provider?.name === LUNCH_FLOW ? "Lunch Flow" : provider?.name;
                  const paused = provider?.name !== LUNCH_FLOW;
                  const removing =
                    deregister.isPending &&
                    deregister.variables === connection.provider_id.toString();
                  return (
                    <li
                      key={connection.provider_id}
                      className="flex items-center gap-4 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{name ?? "Unknown provider"}</p>
                        <p className="text-muted-foreground text-sm">
                          {paused
                            ? "Paused. Your accounts stay, but no longer update."
                            : `Connected ${new Date(connection.created_at).toLocaleDateString(undefined, { dateStyle: "long" })}`}
                        </p>
                      </div>
                      <ConfirmDialog
                        title={`Disconnect ${name}?`}
                        description="The accounts it added, and all their transactions, will be deleted. This can't be undone."
                        action="Disconnect and delete"
                        onConfirm={() =>
                          deregister.mutate(connection.provider_id.toString(), {
                            onSuccess: () => {
                              void connections.refetch();
                              toast.success(`${name} disconnected`);
                            },
                          })
                        }
                      >
                        <Button variant="outline" size="sm" disabled={removing}>
                          {removing && <Loader2 className="animate-spin" />}
                          Disconnect
                        </Button>
                      </ConfirmDialog>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          )}

          <Panel title="Import a bank statement">
            <p className="text-muted-foreground text-sm text-pretty">
              Every bank can export a CSV file. Import one as often as you like: transactions you
              already have are skipped.
            </p>
            <Button variant="outline" className="mt-4" onClick={() => openImport({})}>
              <FileUp />
              Import a file
            </Button>
          </Panel>

          {lunchFlow && !hasLunchFlow && <LunchFlowPanel providerId={lunchFlow.id} />}

          <p className="text-muted-foreground text-sm text-pretty">
            Connecting a bank or broker directly is paused for now. Those connections need a
            commercial contract, and Guilders is run without a company.
          </p>
        </>
      )}
    </SettingsPage>
  );
}

function LunchFlowPanel({ providerId }: { providerId: number }) {
  const [apiKey, setApiKey] = useState("");
  const connect = useConnectApiKey();

  return (
    <Panel title="Sync automatically with Lunch Flow">
      <p className="text-muted-foreground text-sm text-pretty">
        Lunch Flow is a separate paid service that links to your banks. Make an API key under{" "}
        <a
          href="https://lunchflow.app/destinations"
          target="_blank"
          rel="noreferrer"
          className="text-foreground underline underline-offset-4"
        >
          Lunch Flow destinations
        </a>{" "}
        and paste it here to bring those accounts in.
      </p>
      <form
        className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = apiKey.trim();
          if (!trimmed || connect.isPending) return;
          connect.mutate({ providerId: providerId.toString(), apiKey: trimmed });
        }}
      >
        <div className="min-w-0 flex-1 space-y-2">
          <Label htmlFor="lunchflow-api-key">API key</Label>
          <Input
            id="lunchflow-api-key"
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={!apiKey.trim() || connect.isPending}>
          {connect.isPending && <Loader2 className="animate-spin" />}
          {connect.isPending ? "Connecting" : "Connect"}
        </Button>
      </form>
    </Panel>
  );
}
