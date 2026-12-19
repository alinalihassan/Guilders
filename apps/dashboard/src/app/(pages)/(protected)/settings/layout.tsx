import { createFileRoute, Link, Outlet, redirect, useLocation } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { PageHeader } from "@/components/common/page-header";
import { SETTINGS_PAGES } from "@/lib/navigation";

export const Route = createFileRoute("/(pages)/(protected)/settings")({
  beforeLoad: ({ location }) => {
    const path = location.pathname.replace(/\/$/, "") || "/";
    if (path === "/settings") {
      throw redirect({ to: "/settings/account" });
    }
  },
  component: SettingsLayout,
});

function SettingsLayout() {
  const path = useLocation({ select: (location) => location.pathname });
  const nav = useRef<HTMLElement>(null);

  // On a phone the tabs scroll sideways, so bring the current one into view.
  useEffect(() => {
    const bar = nav.current;
    const tab = bar?.querySelector<HTMLElement>(`a[href="${path}"]`);
    if (bar && tab) bar.scrollLeft = tab.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2;
  }, [path]);

  return (
    <>
      <PageHeader title="Settings" />
      <div className="flex flex-col gap-6 md:flex-row md:gap-12">
        <nav
          ref={nav}
          aria-label="Settings"
          className="relative -mx-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:w-44 md:shrink-0 md:flex-col md:px-0"
        >
          {SETTINGS_PAGES.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="text-muted-foreground hover:bg-accent focus-visible:ring-ring rounded-lg px-3 py-2 text-sm whitespace-nowrap outline-none focus-visible:ring-2"
              activeProps={{ className: "bg-accent text-foreground font-medium" }}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="min-w-0 flex-1 lg:max-w-2xl">
          <Outlet />
        </div>
      </div>
    </>
  );
}
