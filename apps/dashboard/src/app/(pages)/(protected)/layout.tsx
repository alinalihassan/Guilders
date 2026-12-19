import { createFileRoute, Outlet, redirect, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { Dialogs } from "@/components/dialogs/dialogs";
import { MobileNav } from "@/components/shell/mobile-nav";
import { Shortcuts } from "@/components/shell/shortcuts";
import { Sidebar } from "@/components/shell/sidebar";
import { TopBar } from "@/components/shell/top-bar";
import { getSession } from "@/lib/session.functions";
import { SavedPreferencesContext } from "@/lib/store";
import { readSavedPreferences } from "@/lib/store/saved-preferences";

export const Route = createFileRoute("/(pages)/(protected)")({
  beforeLoad: async ({ location }) => {
    const session = await getSession();
    if (!session) {
      throw redirect({
        to: "/login",
        search: { redirect: location.href },
      });
    }
  },
  loader: () => readSavedPreferences(),
  component: ProtectedLayout,
});

function ProtectedLayout() {
  const saved = Route.useLoaderData();
  const scroller = useRef<HTMLDivElement>(null);
  const pathname = useRouterState({
    select: (state) => (state.resolvedLocation ?? state.location).pathname,
  });

  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [pathname]);

  return (
    <SavedPreferencesContext value={saved}>
      <div className="flex h-dvh overflow-hidden">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
            <TopBar />
            <main className="mx-auto w-full max-w-6xl px-4 pb-16 md:px-8">
              <Outlet />
            </main>
          </div>
          <MobileNav />
        </div>
        <Dialogs />
        <Shortcuts />
      </div>
    </SavedPreferencesContext>
  );
}
