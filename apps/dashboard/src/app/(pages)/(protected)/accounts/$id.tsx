import type { Account } from "@guilders/api/types";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  FileUp,
  MoreHorizontal,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Trash2,
} from "lucide-react";

import { AccountIcon } from "@/components/accounts/account-icon";
import { BalancePanel } from "@/components/accounts/balance-panel";
import { EmptyState } from "@/components/common/empty-state";
import { Money } from "@/components/common/money";
import { Panel } from "@/components/common/panel";
import { NotFoundPage } from "@/components/not-found-page";
import {
  TransactionList,
  TransactionListSkeleton,
} from "@/components/transactions/transaction-list";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useDialog } from "@/hooks/useDialog";
import { accountSource } from "@/lib/account-types";
import { formatPercent } from "@/lib/money";
import { useAccount, useRemoveAccount } from "@/lib/queries/useAccounts";
import { useSyncAccount } from "@/lib/queries/useConnections";
import { useTransactionSearch } from "@/lib/queries/useTransactions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/(pages)/(protected)/accounts/$id")({
  head: () => ({ meta: [{ title: "Account · Guilders" }] }),
  component: AccountPage,
});

function AccountPage() {
  const { id } = Route.useParams();
  const accountId = /^\d+$/.test(id) ? Number(id) : 0;
  const { data: account, isLoading } = useAccount(accountId);

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-5 pt-8">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-80 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    );
  }
  if (!account) return <NotFoundPage />;

  const value = Number(account.value);
  const cost = Number(account.cost ?? 0);
  const holdings = (account.children ?? []).toSorted((a, b) => Number(b.value) - Number(a.value));
  const isDebt = account.type === "liability";

  return (
    <>
      <AccountHeader account={account} />
      <div className="grid grid-cols-1 gap-5">
        <BalancePanel
          accountId={account.id}
          value={value}
          currency={account.currency}
          caption={account.subtype === "depository" ? "balance" : isDebt ? "owed" : "value"}
        >
          {cost > 0 && !isDebt && (
            <p className="text-muted-foreground mt-5 border-t pt-4 text-sm">
              You paid <Money value={cost} currency={account.currency} />, so you're{" "}
              {value >= cost ? "up" : "down"}{" "}
              <Money
                value={Math.abs(value - cost)}
                currency={account.currency}
                className="text-foreground font-medium"
              />{" "}
              ({formatPercent((value - cost) / cost)}).
            </p>
          )}
        </BalancePanel>
        {holdings.length > 0 && <Holdings holdings={holdings} />}
        {holdings.length === 0 && <AccountTransactions account={account} />}
      </div>
    </>
  );
}

function AccountHeader({ account }: { account: Account }) {
  const navigate = useNavigate();
  const { open: openEdit } = useDialog("editAccount");
  const { open: openConfirmation } = useDialog("confirmation");
  const { open: openImport } = useDialog("import");
  const { open: openAddTransaction } = useDialog("addTransaction");
  const { mutate: removeAccount, isPending: isDeleting } = useRemoveAccount();
  const { mutate: syncAccount, isPending: isSyncing } = useSyncAccount();
  const institution = account.institutionConnection?.institution;
  const isSynced = !!account.institution_connection_id;
  const canSync = isSynced && institution?.provider?.name === "LunchFlow";

  return (
    <header className="flex items-center gap-3 pt-4 pb-6 md:pt-8">
      <AccountIcon account={account} className="size-11" />
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-2xl font-semibold tracking-tight">{account.name}</h1>
        <p className="text-muted-foreground truncate text-sm">{accountSource(account)}</p>
      </div>
      {canSync && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => syncAccount({ accountId: String(account.id) })}
          disabled={isSyncing}
        >
          <RefreshCw className={cn(isSyncing && "animate-spin")} />
          <span className="max-sm:sr-only">{isSyncing ? "Syncing" : "Sync now"}</span>
        </Button>
      )}
      <Button variant="outline" size="sm" onClick={() => openEdit({ account })}>
        <Pencil />
        <span className="max-sm:sr-only">Edit</span>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-9" aria-label="More">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onSelect={() => openAddTransaction({ accountId: account.id })}>
            <Plus className="mr-2 size-4" />
            Add transaction
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => openImport({ accountId: account.id })}>
            <FileUp className="mr-2 size-4" />
            Import a statement
          </DropdownMenuItem>
          {!isSynced && (
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              disabled={isDeleting}
              onSelect={() =>
                openConfirmation({
                  title: `Delete ${account.name}?`,
                  description:
                    "Its transactions and history are deleted too. You can't get them back.",
                  confirmText: "Delete account",
                  variant: "destructive",
                  onConfirm: () =>
                    removeAccount(account.id, {
                      onSuccess: () => navigate({ to: "/accounts" }),
                    }),
                })
              }
            >
              <Trash2 className="mr-2 size-4" />
              Delete account
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}

function Holdings({ holdings }: { holdings: Account[] }) {
  return (
    <Panel title="Holdings">
      <ul className="-my-1">
        {holdings.map((holding) => {
          const value = Number(holding.value);
          const cost = Number(holding.cost ?? 0);
          return (
            <li key={holding.id}>
              <Link
                to="/accounts/$id"
                params={{ id: String(holding.id) }}
                className="hover:bg-muted focus-visible:ring-ring -mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 text-sm outline-none focus-visible:ring-2"
              >
                <AccountIcon account={holding} className="size-9" />
                <span className="min-w-0 flex-1 truncate font-medium">{holding.name}</span>
                {cost > 0 && (
                  <span
                    className={cn(
                      "text-xs tabular-nums",
                      value >= cost ? "text-positive" : "text-destructive",
                    )}
                  >
                    {value >= cost ? "+" : "−"}
                    {formatPercent((value - cost) / cost)}
                  </span>
                )}
                <Money
                  value={value}
                  currency={holding.currency}
                  className="w-28 text-right font-medium"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function AccountTransactions({ account }: { account: Account }) {
  const { data } = useTransactionSearch({ account: account.id }, { limit: 25 });
  const { open: openImport } = useDialog("import");
  const isEveryday = account.subtype === "depository" || account.subtype === "creditcard";

  if (data?.total === 0) {
    if (!isEveryday) return null;
    return (
      <EmptyState
        icon={ReceiptText}
        title="No transactions in this account"
        description="Import a statement to see where the money goes."
      >
        <Button onClick={() => openImport({ accountId: account.id })}>Import a statement</Button>
      </EmptyState>
    );
  }
  return (
    <Panel
      title="Transactions"
      action={
        data &&
        data.total > data.items.length && (
          <Link
            to="/transactions"
            search={{ account: account.id }}
            className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm"
          >
            All {data.total.toLocaleString()} <ArrowRight className="size-3.5" />
          </Link>
        )
      }
    >
      {data ? <TransactionList items={data.items} /> : <TransactionListSkeleton />}
    </Panel>
  );
}
