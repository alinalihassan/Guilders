import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { MonthPanel } from "@/components/home/month-panel";
import { NetWorthPanel } from "@/components/home/net-worth-panel";
import { SetupChecklist } from "@/components/home/setup-checklist";
import { UpcomingPanel } from "@/components/home/upcoming-panel";
import {
  TransactionList,
  TransactionListSkeleton,
} from "@/components/transactions/transaction-list";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useReviewCount } from "@/lib/queries/useInsights";
import { useTransactionSearch } from "@/lib/queries/useTransactions";

export const Route = createFileRoute("/(pages)/(protected)/")({
  head: () => ({ meta: [{ title: "Home · Guilders" }] }),
  component: HomePage,
});

function HomePage() {
  const { data: accounts } = useAccounts();
  const { data: recent, isLoading } = useTransactionSearch({}, { limit: 8 });
  const { data: reviewCount = 0 } = useReviewCount();
  const hasTransactions = isLoading || !!recent?.total;

  return (
    <>
      <PageHeader title="Home">
        {reviewCount > 0 && (
          <Link
            to="/transactions"
            search={{ review: true }}
            className="text-attention hover:bg-muted focus-visible:ring-ring flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium outline-none focus-visible:ring-2"
          >
            {reviewCount.toLocaleString()}
            <span className="-ml-0.5 sm:hidden">to review</span>
            <span className="-ml-0.5 max-sm:hidden">
              {reviewCount === 1 ? "transaction needs" : "transactions need"} a category
            </span>
            <ArrowRight className="size-3.5" />
          </Link>
        )}
      </PageHeader>
      <div className="grid grid-cols-1 gap-5">
        <SetupChecklist />
        {accounts?.length !== 0 && <NetWorthPanel />}
        {hasTransactions && (
          <>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <MonthPanel />
              <UpcomingPanel />
            </div>
            <Panel
              title="Latest transactions"
              action={
                <Link
                  to="/transactions"
                  className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm"
                >
                  All transactions <ArrowRight className="size-3.5" />
                </Link>
              }
            >
              {recent ? (
                <TransactionList items={recent.items} />
              ) : (
                <TransactionListSkeleton rows={8} />
              )}
            </Panel>
          </>
        )}
      </div>
    </>
  );
}
