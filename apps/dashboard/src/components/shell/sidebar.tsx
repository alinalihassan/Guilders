import { Link, useLocation } from "@tanstack/react-router";
import { ChevronDown, ChevronsUpDown, Plus } from "lucide-react";
import { useState } from "react";

import { AccountIcon } from "@/components/accounts/account-icon";
import { Money } from "@/components/common/money";
import { Shortcut } from "@/components/ui/kbd";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDialog } from "@/hooks/useDialog";
import { groupAccounts } from "@/lib/account-groups";
import { NAVIGATION } from "@/lib/navigation";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useReviewCount } from "@/lib/queries/useInsights";
import { useRates } from "@/lib/queries/useRates";
import { useUser } from "@/lib/queries/useUser";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

import { UserAvatar, UserMenu } from "./user-menu";

const ITEM =
  "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium outline-none transition-colors hover:bg-sidebar-accent/70 focus-visible:ring-2 focus-visible:ring-ring";

export function Sidebar() {
  const collapsed = useStore((state) => state.sidebarCollapsed);
  return (
    <aside
      className={cn(
        "bg-sidebar text-sidebar-foreground hidden shrink-0 flex-col border-r transition-[width] duration-200 md:flex",
        collapsed ? "w-[60px]" : "w-64",
      )}
    >
      <Link
        to="/"
        className="focus-visible:ring-ring m-3 flex h-9 items-center gap-2.5 rounded-lg px-1 outline-none focus-visible:ring-2"
      >
        <img src="/assets/logo/logo.svg" alt="" width={28} height={28} />
        {!collapsed && <span className="text-lg font-semibold tracking-tight">Guilders</span>}
        {collapsed && <span className="sr-only">Guilders</span>}
      </Link>
      <Navigation collapsed={collapsed} />
      <div className="mt-5 min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {!collapsed && <AccountList />}
      </div>
      <div className="border-t p-2.5">
        <UserMenu>
          <button type="button" className={cn(ITEM, "h-11 w-full cursor-pointer px-1.5")}>
            <UserAvatar className="size-7" />
            {!collapsed && <UserName />}
            {collapsed && <span className="sr-only">Your account</span>}
          </button>
        </UserMenu>
      </div>
    </aside>
  );
}

function UserName() {
  const { data: user } = useUser();
  return (
    <>
      <span className="min-w-0 flex-1 truncate text-left">
        {String(user?.name || user?.email || "")}
      </span>
      <ChevronsUpDown className="text-muted-foreground size-3.5 shrink-0" />
    </>
  );
}

function Navigation({ collapsed }: { collapsed: boolean }) {
  const { pathname } = useLocation();
  const { data: reviewCount = 0 } = useReviewCount();

  return (
    <nav aria-label="Main" className="grid gap-0.5 px-3">
      {NAVIGATION.map((item) => {
        const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
        const link = (
          <Link
            key={item.to}
            to={item.to}
            aria-current={active ? "page" : undefined}
            className={cn(
              ITEM,
              "group/nav",
              active && "bg-sidebar-accent text-foreground hover:bg-sidebar-accent",
            )}
          >
            <item.icon
              className={cn("size-4 shrink-0", active ? "text-primary" : "text-muted-foreground")}
              strokeWidth={active ? 2.25 : 2}
            />
            {collapsed ? (
              <span className="sr-only">{item.label}</span>
            ) : (
              <>
                <span className="flex-1">{item.label}</span>
                <Shortcut
                  keys={["g", item.key]}
                  className="hidden transition-opacity delay-300 duration-200 group-hover/nav:flex starting:opacity-0"
                />
                {item.to === "/transactions" && reviewCount > 0 && (
                  <span
                    className="text-muted-foreground text-xs tabular-nums group-hover/nav:hidden"
                    title={`${reviewCount} to review`}
                  >
                    {reviewCount}
                  </span>
                )}
              </>
            )}
          </Link>
        );
        if (!collapsed) return link;
        return (
          <Tooltip key={item.to}>
            <TooltipTrigger asChild>{link}</TooltipTrigger>
            <TooltipContent side="right" className="flex items-center">
              {item.label}
              <Shortcut keys={["g", item.key]} />
            </TooltipContent>
          </Tooltip>
        );
      })}
    </nav>
  );
}

function AccountList() {
  const { data: accounts, isLoading } = useAccounts();
  const { data: rates } = useRates();
  const { data: user } = useUser();
  const { open: openAddAccount } = useDialog("addAccount");
  const [closed, setClosed] = useState<string[]>([]);
  const currency = user?.currency ?? "EUR";
  const groups = groupAccounts(accounts, rates, currency);

  if (isLoading) {
    return (
      <div className="grid gap-2 px-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-7" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      {groups.map((group) => {
        const isOpen = !closed.includes(group.key);
        return (
          <section key={group.key}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() =>
                setClosed(
                  isOpen ? [...closed, group.key] : closed.filter((key) => key !== group.key),
                )
              }
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex h-7 w-full cursor-pointer items-center gap-1 rounded-md px-2.5 text-xs outline-none focus-visible:ring-2"
            >
              {group.label}
              <ChevronDown className={cn("size-3 transition-transform", !isOpen && "-rotate-90")} />
              <Money
                value={group.total}
                currency={currency}
                cents={false}
                className="ml-auto font-medium"
              />
            </button>
            {isOpen &&
              group.accounts.map((account) => (
                <Link
                  key={account.id}
                  to="/accounts/$id"
                  params={{ id: String(account.id) }}
                  className={cn(ITEM, "font-normal")}
                  activeProps={{ className: "bg-sidebar-accent text-foreground" }}
                >
                  <AccountIcon account={account} className="size-5" />
                  <span className="min-w-0 flex-1 truncate">{account.name}</span>
                  <Money
                    value={account.value}
                    currency={account.currency}
                    cents={false}
                    className="text-muted-foreground text-xs"
                  />
                </Link>
              ))}
          </section>
        );
      })}
      <button
        type="button"
        onClick={() => openAddAccount()}
        className={cn(ITEM, "text-muted-foreground w-full cursor-pointer font-normal")}
      >
        <Plus className="size-4" />
        Add account
      </button>
    </div>
  );
}
