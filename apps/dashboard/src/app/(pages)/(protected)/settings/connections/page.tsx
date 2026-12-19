import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ChevronRight, FileUp, Landmark, Loader2, type LucideIcon, RefreshCw } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { AccountIcon } from "@/components/accounts/account-icon";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { ErrorState } from "@/components/common/empty-state";
import { Panel } from "@/components/common/panel";
import { BankPickerDialog, BankSetupDialog } from "@/components/connections/bank-dialogs";
import { LunchFlowDialog, Trading212Dialog } from "@/components/connections/key-dialogs";
import { SettingsPage } from "@/components/settings/settings-page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDialog } from "@/hooks/useDialog";
import { formatAgo } from "@/lib/format-time";
import { type ActiveProvider, isActiveProvider } from "@/lib/providers";
import { useAccounts } from "@/lib/queries/useAccounts";
import {
  type Connection,
  isUpdating,
  useConnectBank,
  useDeregisterConnection,
  useDisconnect,
  useInstitutionConnections,
  useRefreshConnections,
  useSyncConnection,
} from "@/lib/queries/useConnections";
import { useProviderConnections } from "@/lib/queries/useProviderConnections";
import { useProviders } from "@/lib/queries/useProviders";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/(pages)/(protected)/settings/connections/")({
  head: () => ({ meta: [{ title: "Connections · Guilders" }] }),
  validateSearch: z.object({
    /** How it went at the bank, from the API's callback. */
    bank: z.enum(["connected", "cancelled", "failed", "no-accounts"]).optional().catch(undefined),
  }),
  component: ConnectionsPage,
});

type OpenDialog = ActiveProvider | "bankSetup" | null;

function ConnectionsPage() {
  const providers = useProviders();
  const keys = useProviderConnections();
  const connections = useInstitutionConnections();
  const { open: openImport } = useDialog("import");
  const [dialog, setDialog] = useState<OpenDialog>(null);
  useBankOutcome();
  useWhenUpdated(connections.data);

  const queries = [providers, keys, connections];
  const idOf = (name: ActiveProvider) => providers.data?.find((item) => item.name === name)?.id;
  const hasKey = (name: ActiveProvider) =>
    !!keys.data?.some((item) => item.provider_id === idOf(name) && item.has_key);
  const bankId = idOf("EnableBanking");
  const brokerId = idOf("Trading212");
  const lunchFlowId = idOf("LunchFlow");
  const hasBankKey = hasKey("EnableBanking");
  const close = () => setDialog(null);

  return (
    <SettingsPage title="Connections" description="Where your accounts and transactions come from.">
      {queries.some((query) => query.isError) ? (
        <ErrorState
          what="your connections"
          onRetry={() => {
            for (const query of queries) void query.refetch();
          }}
        />
      ) : queries.some((query) => query.isPending) ? (
        <>
          <Skeleton className="h-40 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
        </>
      ) : (
        <>
          {!!connections.data?.length && (
            <Panel title="Connected">
              <ul className="-my-1">
                {connections.data.map((connection) => (
                  <ConnectionRow
                    key={connection.id}
                    connection={connection}
                    provider={
                      providers.data?.find(
                        (item) => item.id === connection.provider_connection?.provider_id,
                      )?.name
                    }
                    onReconnect={setDialog}
                    hasBankKey={hasBankKey}
                  />
                ))}
              </ul>
            </Panel>
          )}

          <Panel title="Add a connection">
            <ul className="-my-1">
              {bankId && (
                <Option
                  icon={Landmark}
                  title={hasBankKey ? "Another bank" : "Your bank"}
                  text="Free for European banks, through Enable Banking"
                  onClick={() => setDialog(hasBankKey ? "EnableBanking" : "bankSetup")}
                />
              )}
              {brokerId && !hasKey("Trading212") && (
                <Option
                  image={providers.data?.find((item) => item.id === brokerId)?.logo_url}
                  title="Trading 212"
                  text="Free, with a key from the app"
                  onClick={() => setDialog("Trading212")}
                />
              )}
              {lunchFlowId && !hasKey("LunchFlow") && (
                <Option
                  image="https://www.google.com/s2/favicons?sz=128&domain=lunchflow.app"
                  title="Lunch Flow"
                  text="A paid service for banks in many countries"
                  onClick={() => setDialog("LunchFlow")}
                />
              )}
              <Option
                icon={FileUp}
                title="A file from your bank"
                text="Every bank can export CSV. What you already have is skipped"
                onClick={() => openImport({})}
              />
            </ul>
          </Panel>

          {hasBankKey && bankId && (
            <BankKey providerId={bankId} onReplace={() => setDialog("bankSetup")} />
          )}
        </>
      )}

      {dialog === "bankSetup" && bankId && (
        <BankSetupDialog
          providerId={bankId}
          onClose={close}
          onDone={() => setDialog("EnableBanking")}
        />
      )}
      {dialog === "EnableBanking" && bankId && (
        <BankPickerDialog providerId={bankId} onClose={close} />
      )}
      {dialog === "Trading212" && brokerId && (
        <Trading212Dialog providerId={brokerId} onClose={close} />
      )}
      {dialog === "LunchFlow" && lunchFlowId && (
        <LunchFlowDialog providerId={lunchFlowId} onClose={close} />
      )}
    </SettingsPage>
  );
}

/** Says how it went after coming back from the bank, and waits for the accounts to arrive. */
function useBankOutcome() {
  const { bank } = Route.useSearch();
  const navigate = useNavigate();
  const refresh = useRefreshConnections();

  useEffect(() => {
    if (!bank) return;
    void navigate({ to: "/settings/connections", search: {}, replace: true });
    switch (bank) {
      case "connected":
        toast.success("Bank connected", {
          id: "bank",
          description: "Your accounts and transactions are on their way.",
        });
        void refresh();
        break;
      case "cancelled":
        toast("Nothing was connected", {
          id: "bank",
          description: "You didn't allow access at your bank.",
        });
        break;
      case "no-accounts":
        toast.error("Your bank shared no accounts", {
          id: "bank",
          description: "Link them to your app at Enable Banking first, then connect again.",
          duration: 15_000,
        });
        break;
      case "failed":
        toast.error("That didn't work", {
          id: "bank",
          description: "Something went wrong between your bank and Guilders. Try again.",
        });
    }
    // Only for the outcome in the address, which is cleared right away.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [bank]);
}

/** Shows what an update brought in as soon as it is done. */
function useWhenUpdated(connections: Connection[] | undefined) {
  const refresh = useRefreshConnections();
  const updating = connections?.filter(isUpdating).length ?? 0;
  const before = useRef(0);
  useEffect(() => {
    if (updating < before.current) void refresh();
    before.current = updating;
  });
}

function ConnectionRow({
  connection,
  provider,
  onReconnect,
  hasBankKey,
}: {
  connection: Connection;
  provider: string | undefined;
  onReconnect: (dialog: OpenDialog) => void;
  hasBankKey: boolean;
}) {
  const { data: accounts } = useAccounts();
  const { mutate: disconnect, isPending: isRemoving } = useDisconnect();
  const { mutate: connectBank, isPending: isLeaving } = useConnectBank();
  const { mutate: sync, isPending: isStarting } = useSyncConnection();
  const { institution } = connection;
  const isBusy = isStarting || isUpdating(connection);
  const isActive = isActiveProvider(provider);
  const isBank = provider === "EnableBanking";
  const needsAttention = isActive && (connection.broken || (isBank && !hasBankKey));
  const count =
    accounts?.filter((item) => item.institution_connection_id === connection.id && !item.parent)
      .length ?? 0;

  const reconnect = () => {
    if (isBank && hasBankKey && connection.provider_connection) {
      connectBank({
        providerId: connection.provider_connection.provider_id,
        institutionId: connection.institution_id,
      });
    } else if (isActive) {
      onReconnect(isBank ? "bankSetup" : provider);
    }
  };

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 sm:flex-nowrap">
      <AccountIcon
        account={{
          name: institution.name,
          image: institution.logo_url,
          subtype: provider === "Trading212" ? "brokerage" : "depository",
        }}
        className="size-9"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{institution.name}</p>
        <p className="text-muted-foreground text-xs text-pretty" aria-live="polite">
          {!isActive
            ? "Paused. Your accounts stay, but no longer update."
            : needsAttention
              ? isBank
                ? "Access ran out. Approve it again to keep it up to date."
                : "The key stopped working. Add a new one to keep it up to date."
              : isBusy
                ? "Updating…"
                : connection.sync_status === "failed"
                  ? (connection.sync_error ?? "The last update didn't work.")
                  : `${count} ${count === 1 ? "account" : "accounts"} · ${
                      connection.last_synced_at
                        ? `Updated ${formatAgo(new Date(connection.last_synced_at))}`
                        : "Updates every few hours"
                    }`}
        </p>
      </div>
      {/* Below the name on a phone, so the text keeps its room. */}
      <div
        className={cn(
          "flex items-center gap-1 max-sm:w-full sm:gap-3",
          needsAttention ? "max-sm:pl-12" : "max-sm:pl-9",
        )}
      >
        {needsAttention && (
          <Button size="sm" onClick={reconnect} disabled={isLeaving}>
            {isLeaving && <Loader2 className="animate-spin" />}
            Reconnect
          </Button>
        )}
        {isActive && !needsAttention && (
          <Button
            variant="ghost"
            size="icon"
            className="size-9"
            aria-label={`Update ${institution.name} now`}
            title="Update now"
            disabled={isBusy}
            onClick={() => sync(connection)}
          >
            <RefreshCw className={cn(isBusy && "animate-spin")} />
          </Button>
        )}
        <ConfirmDialog
          title={`Disconnect ${institution.name}?`}
          description="The accounts it added, and all their transactions, will be deleted. This can't be undone."
          action="Disconnect and delete"
          onConfirm={() => disconnect(connection)}
        >
          <Button variant="ghost" size="sm" disabled={isRemoving}>
            {isRemoving && <Loader2 className="animate-spin" />}
            Disconnect
          </Button>
        </ConfirmDialog>
      </div>
    </li>
  );
}

function Option({
  icon: Icon,
  image,
  title,
  text,
  onClick,
}: {
  icon?: LucideIcon;
  image?: string;
  title: string;
  text: string;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="group hover:bg-muted focus-visible:ring-ring -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors outline-none focus-visible:ring-2"
      >
        {Icon ? (
          <span className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-full">
            <Icon className="size-[50%]" />
          </span>
        ) : (
          <AccountIcon
            account={{ name: title, image: image ?? null, subtype: "brokerage" }}
            className="size-9"
          />
        )}
        <OptionText title={title}>{text}</OptionText>
        <ChevronRight className="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
      </button>
    </li>
  );
}

function OptionText({ title, children }: { title: string; children: ReactNode }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-medium">{title}</span>
      <span className="text-muted-foreground block text-xs text-pretty">{children}</span>
    </span>
  );
}

/** The one thing that isn't tied to a single bank. */
function BankKey({ providerId, onReplace }: { providerId: number; onReplace: () => void }) {
  const { mutate: remove, isPending } = useDeregisterConnection();
  return (
    <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 text-sm">
      <p>Banks connect through your own app at Enable Banking.</p>
      <div className="-mr-3 flex">
        <Button variant="ghost" size="sm" onClick={onReplace}>
          Replace key
        </Button>
        <ConfirmDialog
          title="Remove your Enable Banking key?"
          description="Every bank connected through it goes with it: their accounts and all their transactions will be deleted. This can't be undone."
          action="Remove and delete"
          onConfirm={() =>
            remove(providerId, { onSuccess: () => toast.success("Bank connections removed") })
          }
        >
          <Button variant="ghost" size="sm" disabled={isPending}>
            Remove
          </Button>
        </ConfirmDialog>
      </div>
    </div>
  );
}
