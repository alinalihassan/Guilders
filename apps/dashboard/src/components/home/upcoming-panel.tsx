import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { Money } from "@/components/common/money";
import { Panel } from "@/components/common/panel";
import { RecurringLogo } from "@/components/common/recurring-logo";
import { Skeleton } from "@/components/ui/skeleton";
import { useDialog } from "@/hooks/useDialog";
import { formatDay, today, toDay } from "@/lib/date-range";
import { useRecurring } from "@/lib/queries/useInsights";
import { useMerchants } from "@/lib/queries/useMerchants";
import { daysUntil, renewingSoon } from "@/lib/recurring";

export function UpcomingPanel() {
  const { data: recurring, isLoading } = useRecurring();
  const { data: merchants } = useMerchants();
  const { open } = useDialog("recurring");
  const limit = new Date();
  limit.setDate(limit.getDate() + 31);
  // A yearly one always gets a place, because it's easily forgotten.
  const renewing = renewingSoon(recurring ?? []).slice(0, 3);
  const upcoming = (recurring ?? [])
    .filter((item) => !renewing.includes(item))
    .filter((item) => item.next_date >= today() && item.next_date <= toDay(limit))
    .toSorted((a, b) => a.next_date.localeCompare(b.next_date))
    .slice(0, 7 - renewing.length);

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
      ) : upcoming.length + renewing.length === 0 ? (
        <p className="text-muted-foreground py-10 text-center text-sm text-balance">
          Nothing expected in the next month. Bills and subscriptions appear here once they've
          repeated a few times.
        </p>
      ) : (
        <ul className="grid gap-0.5">
          {[...renewing, ...upcoming].map((item) => {
            const merchant = merchants?.find((candidate) => candidate.id === item.merchant_id);
            return (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => open({ id: item.key })}
                  className="hover:bg-muted/70 focus-visible:ring-ring -mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm transition-colors outline-none focus-visible:ring-2"
                >
                  <RecurringLogo item={item} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{merchant?.name ?? "\u00a0"}</span>
                    <span className="text-muted-foreground text-xs">
                      {renewing.includes(item) && (
                        <span className="text-attention font-medium">Yearly, renews </span>
                      )}
                      {formatDay(item.next_date, { weekday: true })}, {daysUntil(item.next_date)}
                    </span>
                  </span>
                  <Money value={item.last_amount} currency={item.currency} signed />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
