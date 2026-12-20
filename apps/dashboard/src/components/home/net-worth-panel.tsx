import { Link } from "@tanstack/react-router";

import { BalancePanel } from "@/components/accounts/balance-panel";
import { Money } from "@/components/common/money";
import { TextSkeleton } from "@/components/ui/skeleton";
import { type AccountGroupKey, groupAccounts } from "@/lib/account-groups";
import { formatPercent } from "@/lib/money";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useRates } from "@/lib/queries/useRates";
import { useUser } from "@/lib/queries/useUser";
import { cn } from "@/lib/utils";

export const GROUP_COLORS: Record<AccountGroupKey, string> = {
  cash: "bg-chart-cash",
  investments: "bg-chart-investments",
  property: "bg-chart-property",
  debts: "bg-chart-debts",
};

export function NetWorthPanel() {
  const { data: accounts } = useAccounts();
  const { data: rates } = useRates();
  const { data: user } = useUser();
  const currency = user?.currency ?? "EUR";
  const groups = groupAccounts(accounts, rates, currency);
  const owned = groups.reduce((sum, group) => sum + Math.max(group.total, 0), 0);
  const ready = accounts && rates && user;

  return (
    <BalancePanel
      value={ready ? groups.reduce((sum, group) => sum + group.total, 0) : undefined}
      currency={currency}
      caption="net worth"
    >
      <ul className="mt-5 grid grid-cols-2 gap-4 border-t pt-5 sm:flex sm:gap-0">
        {!accounts &&
          Object.keys(GROUP_COLORS).map((key) => (
            <li key={key} className="sm:flex-1">
              <span className="block text-sm">
                <TextSkeleton>Investments</TextSkeleton>
              </span>
              <span className="mt-1 block font-medium">
                <TextSkeleton>€10,000.00</TextSkeleton>
              </span>
              <span className="block text-xs">
                <TextSkeleton>10% of what you own</TextSkeleton>
              </span>
            </li>
          ))}
        {groups.map((group) => (
          <li key={group.key} className="sm:flex-1">
            <Link
              to="/accounts"
              className="focus-visible:ring-ring group block rounded-md outline-none focus-visible:ring-2"
            >
              <span className="text-muted-foreground flex items-center gap-2 text-sm group-hover:underline">
                <span className={cn("size-2 rounded-full", GROUP_COLORS[group.key])} />
                {group.label}
              </span>
              <span className="mt-1 block">
                <Money value={group.total} currency={currency} className="font-medium" />
                <span className="text-muted-foreground block text-xs">
                  {owned > 0 && `${formatPercent(group.total / owned)} of what you own`}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </BalancePanel>
  );
}
