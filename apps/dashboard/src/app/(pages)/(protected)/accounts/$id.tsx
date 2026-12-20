import type { Account } from "@guilders/api/types";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ChartCandlestick,
  FileUp,
  MoreHorizontal,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";

import { AccountIcon } from "@/components/accounts/account-icon";
import { BalancePanel } from "@/components/accounts/balance-panel";
import { EarningsPanel, SoldPanel } from "@/components/accounts/earnings";
import { Change } from "@/components/accounts/symbol-field";
import { TradesPanel } from "@/components/accounts/trades";
import { useDeleteAccount } from "@/components/accounts/use-delete-account";
import { ValuationsPanel } from "@/components/accounts/valuations-panel";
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
import { Skeleton, TextSkeleton } from "@/components/ui/skeleton";
import { useDialog } from "@/hooks/useDialog";
import { accountSource } from "@/lib/account-types";
import { formatPercent, formatUnits } from "@/lib/money";
import { isActiveProvider } from "@/lib/providers";
import { useAccount } from "@/lib/queries/useAccounts";
import { useSyncAccount } from "@/lib/queries/useConnections";
import { useHousePrices } from "@/lib/queries/useMarket";
import { useTransactionSearch } from "@/lib/queries/useTransactions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/(pages)/(protected)/accounts/$id")({
  head: () => ({ meta: [{ title: "Account · Guilders" }] }),
  component: AccountPage,
});

const HEADER = "flex items-center gap-3 pt-4 pb-6 md:pt-8";

function AccountPage() {
  const { id } = Route.useParams();
  const accountId = /^\d+$/.test(id) ? Number(id) : 0;
  const { data: account, isLoading } = useAccount(accountId);
  const name = account?.name;
  useEffect(() => {
    if (name) document.title = `${name} · Guilders`;
  }, [name]);

  if (isLoading) {
    return (
      <>
        <header className={HEADER}>
          <Skeleton className="size-11 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-2xl font-semibold tracking-tight">
              <TextSkeleton>My account</TextSkeleton>
            </p>
            <p className="truncate text-sm">
              <TextSkeleton>Bank account</TextSkeleton>
            </p>
          </div>
          <Skeleton className="h-9 w-[42px] rounded-lg sm:w-[75px]" />
          <Skeleton className="size-9 rounded-lg" />
        </header>
        <div className="grid grid-cols-1 gap-5">
          <Skeleton className="h-96 rounded-xl" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      </>
    );
  }
  if (!account) return <NotFoundPage />;

  const value = Number(account.value);
  const cost = Number(account.cost ?? 0);
  const holdings = (account.children ?? [])
    // What was sold completely is in the earnings instead.
    .filter((item) => !item.ticker || Number(item.units) !== 0)
    .toSorted((a, b) => Number(b.value) - Number(a.value));
  // Nothing to draw yet; the page starts with what to add.
  const isNewPortfolio = account.subtype === "brokerage" && !holdings.length && value === 0;
  const isDebt = account.type === "liability";

  return (
    <>
      <AccountHeader account={account} />
      <div className="grid grid-cols-1 gap-5">
        {!isNewPortfolio && (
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
        )}
        {account.ticker?.startsWith("CBS:") ? (
          <HouseNote symbol={account.ticker} />
        ) : (
          account.ticker && Number(account.units) > 0 && <HoldingDetails account={account} />
        )}
        <EarningsPanel account={account} />
        {account.subtype === "brokerage" && <Holdings account={account} holdings={holdings} />}
        <History key={account.id} account={account} />
        <ValuationsPanel account={account} />
        {account.parent == null && <AccountTransactions account={account} />}
      </div>
    </>
  );
}

/** Picking something that was sold shows only its trades. */
function History({ account }: { account: Account }) {
  const [symbol, setSymbol] = useState<string | null>(null);
  return (
    <>
      <SoldPanel account={account} selected={symbol} onSelect={setSymbol} />
      <TradesPanel account={account} selected={symbol} onSelect={setSymbol} />
    </>
  );
}

function AccountHeader({ account }: { account: Account }) {
  const { open: openEdit } = useDialog("editAccount");
  const { open: openImport } = useDialog("import");
  const { open: openAddTransaction } = useDialog("addTransaction");
  const askToDelete = useDeleteAccount();
  const { data: parent } = useAccount(account.parent ?? 0);
  const takesTransactions = account.subtype === "depository" || account.subtype === "creditcard";
  const { mutate: syncAccount, isPending: isSyncing } = useSyncAccount();
  const institution = account.institutionConnection?.institution;
  const isSynced = !!account.institution_connection_id;
  const canSync = isSynced && isActiveProvider(institution?.provider?.name);

  return (
    <header className={HEADER}>
      <AccountIcon account={account} className="size-11" />
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-2xl font-semibold tracking-tight">{account.name}</h1>
        <p className="text-muted-foreground truncate text-sm">
          {parent ? (
            <>
              In{" "}
              <Link
                to="/accounts/$id"
                params={{ id: String(parent.id) }}
                className="hover:text-foreground underline-offset-4 hover:underline"
              >
                {parent.name}
              </Link>
            </>
          ) : (
            accountSource(account)
          )}
        </p>
      </div>
      {canSync && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => syncAccount({ accountId: account.id })}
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
          {takesTransactions && (
            <>
              <DropdownMenuItem onSelect={() => openAddTransaction({ accountId: account.id })}>
                <Plus className="mr-2 size-4" />
                Add transaction
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => openImport({ accountId: account.id })}>
                <FileUp className="mr-2 size-4" />
                Import a statement
              </DropdownMenuItem>
            </>
          )}
          {!isSynced && (
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => askToDelete(account)}
            >
              <Trash2 className="mr-2 size-4" />
              Delete
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}

function Holdings({ account, holdings }: { account: Account; holdings: Account[] }) {
  const { open: openAddHolding } = useDialog("addHolding");
  const isSynced = !!account.institution_connection_id;
  const total = holdings.reduce((sum, holding) => sum + Number(holding.value), 0);
  // Shares of the whole only mean something in one currency.
  const sameCurrency = holdings.every((holding) => holding.currency === holdings[0]!.currency);
  const add = () => openAddHolding({ accountId: account.id });

  if (!holdings.length) {
    if (isSynced) return null;
    return (
      <EmptyState
        icon={ChartCandlestick}
        title="What's in this account?"
        description="Add your shares, funds and coins. Their value follows the market from then on."
      >
        <Button onClick={add}>Add a holding</Button>
      </EmptyState>
    );
  }
  return (
    <Panel
      title="Holdings"
      action={
        !isSynced && (
          <Button size="sm" variant="outline" onClick={add}>
            <Plus />
            Add
          </Button>
        )
      }
    >
      <ul className="-my-1">
        {holdings.map((holding) => {
          const value = Number(holding.value);
          const cost = Number(holding.cost ?? 0);
          const units = Number(holding.units ?? 0);
          const share = sameCurrency && total > 0 ? value / total : null;
          return (
            <li key={holding.id}>
              <Link
                to="/accounts/$id"
                params={{ id: String(holding.id) }}
                className="hover:bg-muted focus-visible:ring-ring -mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 text-sm transition-colors outline-none focus-visible:ring-2"
              >
                <AccountIcon account={holding} className="size-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{holding.name}</span>
                  <span className="text-muted-foreground block truncate text-xs">
                    {units > 0 ? (
                      <>
                        {formatUnits(units)} ×{" "}
                        <Money value={value / units} currency={holding.currency} />
                      </>
                    ) : (
                      "In the account"
                    )}
                  </span>
                </span>
                {share != null && (
                  <span className="hidden w-32 items-center gap-2 md:flex">
                    <span className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
                      <span
                        className="bg-primary/60 block h-full rounded-full"
                        style={{ width: `${Math.max(share * 100, 1)}%` }}
                      />
                    </span>
                    <span className="text-muted-foreground w-9 text-right text-xs tabular-nums">
                      {formatPercent(share)}
                    </span>
                  </span>
                )}
                <span className="w-28 text-right">
                  <Money value={value} currency={holding.currency} className="block font-medium" />
                  {cost > 0 && units > 0 && (
                    <Change value={value / cost - 1} className="block text-xs" />
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function HouseNote({ symbol }: { symbol: string }) {
  const { data } = useHousePrices(symbol, new Date().toISOString().slice(0, 10));
  return (
    <p className="text-muted-foreground px-1 text-sm text-pretty">
      An estimate that follows what homes{" "}
      {data?.region === "Netherlands" ? "in the Netherlands" : data && `in ${data.region}`} sell
      for, from Statistics Netherlands
      {data && `. Last updated for ${data.as_of.replace("-Q", ", quarter ")}`}.
    </p>
  );
}

function HoldingDetails({ account }: { account: Account }) {
  const units = Number(account.units);
  const cost = Number(account.cost ?? 0);
  const facts = [
    { label: "You own", value: formatUnits(units) },
    {
      label: "Price",
      value: <Money value={Number(account.value) / units} currency={account.currency} />,
    },
    cost > 0 && {
      label: "Average paid",
      value: <Money value={cost / units} currency={account.currency} />,
    },
    { label: "Symbol", value: account.ticker },
  ].filter((fact) => !!fact);
  return (
    <Panel>
      <dl className="grid grid-cols-2 gap-4 sm:flex sm:justify-between">
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt className="text-muted-foreground text-xs">{fact.label}</dt>
            <dd className="mt-0.5 font-medium tabular-nums">{fact.value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

function AccountTransactions({ account }: { account: Account }) {
  const { data } = useTransactionSearch({ account: account.id }, { limit: 25 });
  const { open: openImport } = useDialog("import");
  const isEveryday = account.subtype === "depository" || account.subtype === "creditcard";

  if (!isEveryday && !data?.total) return null;
  if (data?.total === 0) {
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
