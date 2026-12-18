import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { MerchantLogo } from "@/components/common/merchant-logo";
import { Money } from "@/components/common/money";
import { Panel } from "@/components/common/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDay, today, toDay } from "@/lib/date-range";
import { useRecurring } from "@/lib/queries/useInsights";
import { useMerchants } from "@/lib/queries/useMerchants";

export function UpcomingPanel() {
  const { data: recurring, isLoading } = useRecurring();
  const { data: merchants } = useMerchants();
  const limit = new Date();
  limit.setDate(limit.getDate() + 31);
  const upcoming = (recurring ?? [])
    .filter((item) => item.next_date >= today() && item.next_date <= toDay(limit))
    .toSorted((a, b) => a.next_date.localeCompare(b.next_date))
    .slice(0, 6);

  return (
    <Panel
      title="Coming up"
      action={
        <Link
          to="/recurring"
          className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm"
        >
          Recurring <ArrowRight className="size-3.5" />
        </Link>
      }
    >
      {isLoading ? (
        <Skeleton className="h-56" />
      ) : upcoming.length === 0 ? (
        <p className="text-muted-foreground py-10 text-center text-sm text-balance">
          Nothing expected in the next month. Bills and subscriptions appear here once they've
          repeated a few times.
        </p>
      ) : (
        <ul className="grid gap-1">
          {upcoming.map((item) => {
            const merchant = merchants?.find((candidate) => candidate.id === item.merchant_id);
            return (
              <li key={item.key} className="flex items-center gap-3 py-1.5 text-sm">
                <MerchantLogo
                  key={merchant?.logo_url}
                  name={merchant?.name ?? ""}
                  logoUrl={merchant?.logo_url}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{merchant?.name}</span>
                  <span className="text-muted-foreground text-xs">
                    {formatDay(item.next_date, { weekday: true })}
                  </span>
                </span>
                <Money value={item.last_amount} currency={item.currency} signed />
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
