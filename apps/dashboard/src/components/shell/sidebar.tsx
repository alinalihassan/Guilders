import { Link, useLocation } from "@tanstack/react-router";
import { ChevronDown, ChevronsUpDown, Plus } from "lucide-react";
import { type ReactNode, useState } from "react";

import { AccountIcon } from "@/components/accounts/account-icon";
import { Money } from "@/components/common/money";
import { Shortcut } from "@/components/ui/kbd";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDialog } from "@/hooks/useDialog";
import { groupAccounts } from "@/lib/account-groups";
import { NAVIGATION } from "@/lib/navigation";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useRecurring, useReviewCount } from "@/lib/queries/useInsights";
import { useRates } from "@/lib/queries/useRates";
import { useUser } from "@/lib/queries/useUser";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

import { UserAvatar, UserMenu } from "./user-menu";

const ITEM =
  "flex h-9 items-center rounded-lg px-2.5 text-sm font-medium outline-none transition-colors hover:bg-sidebar-accent/70 focus-visible:ring-2 focus-visible:ring-ring overflow-hidden";
/**
 * What is in an item keeps its full width while the sidebar moves, so the edge slides over the
 * text. Letting it shrink along would cut and wrap every word on the way.
 */
const CONTENT = "flex w-full min-w-[196px] shrink-0 items-center gap-2.5 whitespace-nowrap";

/** Fades text out early while closing, and in late while opening. */
function fade(collapsed: boolean): string {
  return cn(
    "transition-opacity group-data-[still]/sidebar:transition-none motion-reduce:transition-none",
    collapsed ? "opacity-0 duration-100" : "opacity-100 delay-75 duration-150",
  );
}

/** For what changes size along with the sidebar, at the same pace. */
const ALONG =
  "duration-200 ease-out group-data-[still]/sidebar:transition-none motion-reduce:transition-none";

export function Sidebar() {
  const collapsed = useStore((state) => state.sidebarCollapsed);
  const moved = useStore((state) => state.sidebarMoved);
  return (
    <aside
      data-still={moved ? undefined : ""}
      className={cn(
        "group/sidebar bg-sidebar text-sidebar-foreground hidden shrink-0 flex-col overflow-hidden border-r md:flex",
        moved && "transition-[width] duration-200 ease-out motion-reduce:transition-none",
        collapsed ? "w-[60px]" : "w-64",
      )}
    >
      <Link
        to="/"
        className="focus-visible:ring-ring m-3 flex h-9 items-center gap-2.5 overflow-hidden rounded-lg px-1 whitespace-nowrap outline-none focus-visible:ring-2"
      >
        <img src="/assets/logo/logo.svg" alt="" width={28} height={28} className="shrink-0" />
        <span className={cn("text-lg font-semibold tracking-tight", fade(collapsed))}>
          Guilders
        </span>
      </Link>
      <Navigation collapsed={collapsed} />
      <div
        aria-hidden
        className={cn(
          "bg-border mx-5 h-px shrink-0 transition-[margin,opacity]",
          ALONG,
          collapsed ? "my-2.5" : "mt-3 mb-1.5 opacity-0",
        )}
      />
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 pb-3">
        <AccountList collapsed={collapsed} />
      </div>
      <div className="border-t p-2.5">
        <UserMenu>
          <button type="button" className={cn(ITEM, "h-11 w-full cursor-pointer px-1.5")}>
            <span className={CONTENT}>
              <UserAvatar className="size-7" />
              <UserName className={fade(collapsed)} />
            </span>
          </button>
        </UserMenu>
      </div>
    </aside>
  );
}

function UserName({ className }: { className: string }) {
  const { data: user } = useUser();
  return (
    <span className={cn("flex min-w-0 flex-1 items-center gap-2", className)}>
      <span className="min-w-0 flex-1 truncate text-left">
        {String(user?.name || user?.email || "Your account")}
      </span>
      <ChevronsUpDown className="text-muted-foreground size-3.5 shrink-0" />
    </span>
  );
}

function Navigation({ collapsed }: { collapsed: boolean }) {
  const { pathname } = useLocation();
  const { data: reviewCount = 0 } = useReviewCount();
  const { data: recurring } = useRecurring();
  const waiting: Partial<Record<string, { count: number; label: string }>> = {
    "/transactions": { count: reviewCount, label: "to review" },
    "/recurring": {
      count: recurring?.filter((item) => item.status === "detected").length ?? 0,
      label: "to confirm",
    },
  };

  return (
    <nav aria-label="Main" className="grid gap-0.5 px-3">
      {NAVIGATION.map((item) => {
        const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
        const todo = waiting[item.to];
        return (
          <WhenCollapsed
            key={item.to}
            collapsed={collapsed}
            tip={
              <>
                {item.label}
                <Shortcut keys={["g", item.key]} />
              </>
            }
          >
            <Link
              to={item.to}
              aria-current={active ? "page" : undefined}
              className={cn(
                ITEM,
                "group/nav",
                active && "bg-sidebar-accent text-foreground hover:bg-sidebar-accent",
              )}
            >
              <span className={CONTENT}>
                <item.icon
                  className={cn(
                    "size-4 shrink-0",
                    active ? "text-primary" : "text-muted-foreground",
                  )}
                  strokeWidth={active ? 2.25 : 2}
                />
                <span className={cn("flex flex-1 items-center", fade(collapsed))}>
                  <span className="flex-1">{item.label}</span>
                  <Shortcut
                    keys={["g", item.key]}
                    className="hidden transition-opacity delay-300 duration-200 group-hover/nav:flex starting:opacity-0"
                  />
                  {!!todo?.count && (
                    <span
                      className="text-muted-foreground text-xs tabular-nums group-hover/nav:hidden"
                      title={`${todo.count} ${todo.label}`}
                    >
                      {todo.count}
                    </span>
                  )}
                </span>
              </span>
            </Link>
          </WhenCollapsed>
        );
      })}
    </nav>
  );
}

/** Says what an icon is when its name doesn't fit. The item itself stays the same element. */
function WhenCollapsed({
  collapsed,
  tip,
  children,
}: {
  collapsed: boolean;
  tip: ReactNode;
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Tooltip open={collapsed && isOpen} onOpenChange={setIsOpen}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right" className="flex items-center">
        {tip}
      </TooltipContent>
    </Tooltip>
  );
}

function AccountList({ collapsed }: { collapsed: boolean }) {
  const { data: accounts, isLoading } = useAccounts();
  const { data: rates } = useRates();
  const { data: user } = useUser();
  const { open: openAddAccount } = useDialog("addAccount");
  const [closed, setClosed] = useState<string[]>([]);
  const currency = user?.currency ?? "EUR";
  const groups = groupAccounts(accounts, rates, currency);

  if (isLoading) {
    return (
      <div className="grid gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-7" />
        ))}
      </div>
    );
  }

  return (
    <div
      className={cn("grid grid-cols-1 transition-[gap]", ALONG, collapsed ? "gap-0.5" : "gap-3")}
    >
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
              // Nothing of it can be seen then.
              tabIndex={collapsed ? -1 : undefined}
              aria-hidden={collapsed || undefined}
              className={cn(
                "text-muted-foreground hover:text-foreground focus-visible:ring-ring flex w-full cursor-pointer items-center overflow-hidden rounded-md px-2.5 text-xs outline-none transition-[height] focus-visible:ring-2",
                ALONG,
                collapsed ? "pointer-events-none h-0" : "h-7",
              )}
            >
              <span className={cn(CONTENT, "gap-1", fade(collapsed))}>
                {group.label}
                <ChevronDown
                  className={cn("size-3 transition-transform", !isOpen && "-rotate-90")}
                />
                <Money
                  value={group.total}
                  currency={currency}
                  cents={false}
                  className="ml-auto font-medium"
                />
              </span>
            </button>
            {isOpen &&
              group.accounts.map((account) => (
                <WhenCollapsed key={account.id} collapsed={collapsed} tip={account.name}>
                  <Link
                    to="/accounts/$id"
                    params={{ id: String(account.id) }}
                    className={cn(ITEM, "px-2 font-normal")}
                    activeProps={{ className: "bg-sidebar-accent text-foreground" }}
                  >
                    <span className={CONTENT}>
                      <AccountIcon account={account} className="size-5" />
                      <span
                        className={cn("flex min-w-0 flex-1 items-center gap-2", fade(collapsed))}
                      >
                        <span className="min-w-0 flex-1 truncate">{account.name}</span>
                        <Money
                          value={account.value}
                          currency={account.currency}
                          cents={false}
                          className="text-muted-foreground text-xs"
                        />
                      </span>
                    </span>
                  </Link>
                </WhenCollapsed>
              ))}
          </section>
        );
      })}
      <WhenCollapsed collapsed={collapsed} tip="Add account">
        <button
          type="button"
          onClick={() => openAddAccount()}
          className={cn(ITEM, "text-muted-foreground w-full cursor-pointer font-normal")}
        >
          <span className={CONTENT}>
            <Plus className="size-4 shrink-0" />
            <span className={fade(collapsed)}>Add account</span>
          </span>
        </button>
      </WhenCollapsed>
    </div>
  );
}
