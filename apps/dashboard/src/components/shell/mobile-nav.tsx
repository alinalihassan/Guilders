import { Link, useLocation } from "@tanstack/react-router";

import { NAVIGATION } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/** Six don't fit on a phone. Home links to the budgets. */
const ITEMS = NAVIGATION.filter((item) => item.to !== "/budgets");

export function MobileNav() {
  const { pathname } = useLocation();
  return (
    <nav
      aria-label="Main"
      className="bg-background grid grid-cols-5 border-t pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {ITEMS.map((item) => {
        const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
        return (
          <Link
            key={item.to}
            to={item.to}
            aria-current={active ? "page" : undefined}
            className={cn(
              "focus-visible:ring-ring flex h-14 flex-col items-center justify-center gap-1 text-[11px] outline-none focus-visible:ring-2 focus-visible:ring-inset",
              active ? "text-primary font-medium" : "text-muted-foreground",
            )}
          >
            <item.icon className="size-5" strokeWidth={active ? 2.25 : 1.75} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
