import type { Account } from "@guilders/api/types";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Landmark, Plus } from "lucide-react";

import { AccountIcon } from "@/components/accounts/account-icon";
import { Sparkline } from "@/components/charts/line-chart";
import { EmptyState, ErrorState } from "@/components/common/empty-state";
import { Money } from "@/components/common/money";
import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
import { Skeleton, TextSkeleton } from "@/components/ui/skeleton";
import { useDialog } from "@/hooks/useDialog";
import { groupAccounts } from "@/lib/account-groups";
import { accountSource } from "@/lib/account-types";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useBalanceHistory } from "@/lib/queries/useBalanceHistory";
import { useRates } from "@/lib/queries/useRates";
import { useUser } from "@/lib/queries/useUser";
import { plural } from "@/lib/utils";

export const Route = createFileRoute("/(pages)/(protected)/accounts/")({
  head: () => ({ meta: [{ title: "Accounts · Guilders" }] }),
  component: AccountsPage,
});

function AccountsPage() {
  const { data: accounts, isLoading, isError, refetch } = useAccounts();
  const { data: rates } = useRates();
  const { data: user } = useUser();
  const { open: openAddAccount } = useDialog("addAccount");
  const currency = user?.currency ?? "EUR";
  const groups = groupAccounts(accounts, rates, currency);
  const owned = groups.reduce((sum, group) => sum + Math.max(group.total, 0), 0);
  const owed = groups.reduce((sum, group) => sum - Math.min(group.total, 0), 0);

  return (
    <>
      <PageHeader
        title="Accounts"
        description={
          isLoading ? (
            <TextSkeleton>You own €100,000 and owe €100,000.</TextSkeleton>
          ) : (
            groups.length > 0 && (
              <>
                You own <Money value={owned} currency={currency} cents="auto" />
                {owed > 0 && (
                  <>
                    {" "}
                    and owe <Money value={owed} currency={currency} cents="auto" />
                  </>
                )}
                .
              </>
            )
          )
        }
      >
        <Button size="sm" onClick={() => openAddAccount()}>
          <Plus />
          Add account
        </Button>
      </PageHeader>
      {isError ? (
        <ErrorState what="your accounts" onRetry={refetch} />
      ) : isLoading ? (
        <div className="grid grid-cols-1 gap-5">
          <Skeleton className="h-40 rounded-xl" />
          <Skeleton className="h-40 rounded-xl" />
        </div>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Landmark}
          title="No accounts yet"
          description="Add what you own and what you owe: bank accounts, investments, a house, a car, a loan."
        >
          <Button onClick={() => openAddAccount()}>Add account</Button>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-5">
          {groups.map((group) => (
            <Panel
              key={group.key}
              title={group.label}
              action={<Money value={group.total} currency={currency} className="font-semibold" />}
            >
              <ul className="-my-1">
                {group.accounts.map((account) => (
                  <AccountRow key={account.id} account={account} />
                ))}
              </ul>
            </Panel>
          ))}
        </div>
      )}
    </>
  );
}

function AccountRow({ account }: { account: Account }) {
  const { data: history } = useBalanceHistory(account.id, "3M");
  const holdings = account.children?.length ?? 0;
  return (
    <li>
      <Link
        to="/accounts/$id"
        params={{ id: String(account.id) }}
        className="hover:bg-muted focus-visible:ring-ring -mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 outline-none focus-visible:ring-2"
      >
        <AccountIcon account={account} className="size-9" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{account.name}</span>
          <span className="text-muted-foreground block truncate text-xs">
            {[
              accountSource(account),
              holdings > 0 && plural(holdings, "holding"),
              account.institutionConnection?.broken && "Not syncing",
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        <Sparkline
          values={(history ?? []).map((item) => Number(item.balance))}
          className="hidden h-6 w-28 sm:block"
        />
        <Money
          value={account.value}
          currency={account.currency}
          className="w-28 text-right text-sm font-medium"
        />
      </Link>
    </li>
  );
}
