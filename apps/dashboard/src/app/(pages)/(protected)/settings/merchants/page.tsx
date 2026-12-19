import type { Merchant } from "@guilders/api/types";
import { createFileRoute } from "@tanstack/react-router";
import { ChevronRight, Plus, Search, Store } from "lucide-react";
import { useState } from "react";

import { EmptyState, ErrorState } from "@/components/common/empty-state";
import { MerchantLogo } from "@/components/common/merchant-logo";
import { Panel } from "@/components/common/panel";
import { Segmented } from "@/components/common/segmented";
import { SettingsPage } from "@/components/settings/settings-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useMerchants } from "@/lib/queries/useMerchants";

import { MerchantDialog } from "./-merchant-dialog";

export const Route = createFileRoute("/(pages)/(protected)/settings/merchants/")({
  head: () => ({ meta: [{ title: "Merchants · Guilders" }] }),
  component: MerchantsPage,
});

const PAGE = 50;

function MerchantsPage() {
  const { data: merchants = [], isLoading, isError, refetch } = useMerchants();
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [order, setOrder] = useState<"payments" | "name">("payments");
  const [editing, setEditing] = useState<Merchant | "new" | null>(null);

  const term = search.trim().toLowerCase();
  const matches = merchants
    .filter((item) => item.name.toLowerCase().includes(term))
    // The API sorts by name already.
    .toSorted((a, b) => (order === "name" ? 0 : (b.payments ?? 0) - (a.payments ?? 0)));

  return (
    <SettingsPage
      title="Merchants"
      description="Shops and companies found in your transactions. Rename one and it changes everywhere; give two the same name to put them together."
      action={
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus />
          New merchant
        </Button>
      }
    >
      {isError ? (
        <ErrorState what="your merchants" onRetry={() => void refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : merchants.length === 0 ? (
        <EmptyState
          icon={Store}
          title="No merchants yet"
          description="They're added for you as transactions come in."
        />
      ) : (
        <Panel>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <div className="relative min-w-48 flex-1">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
              <Input
                type="search"
                aria-label="Search merchants"
                placeholder={`Search ${merchants.length} merchants`}
                className="pl-9"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setShown(PAGE);
                }}
              />
            </div>
            <Segmented
              label="Order"
              value={order}
              onChange={setOrder}
              options={[
                { value: "payments", label: "Most used" },
                { value: "name", label: "A–Z" },
              ]}
            />
          </div>
          {matches.length === 0 && (
            <p className="text-muted-foreground py-6 text-center text-sm">
              No merchant is called “{search.trim()}”.
            </p>
          )}
          <ul className="-mx-2">
            {matches.slice(0, shown).map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setEditing(item)}
                  className="group hover:bg-accent focus-visible:ring-ring flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm outline-none focus-visible:ring-2"
                >
                  <MerchantLogo name={item.name} logoUrl={item.logo_url} />
                  <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span>
                  <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                    {item.payments
                      ? `${item.payments.toLocaleString()} ${item.payments === 1 ? "payment" : "payments"}`
                      : "Not used"}
                  </span>
                  <ChevronRight
                    aria-hidden
                    className="text-muted-foreground size-4 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                  />
                </button>
              </li>
            ))}
          </ul>
          {matches.length > shown && (
            <Button
              variant="outline"
              className="mt-3 w-full"
              onClick={() => setShown((value) => value + PAGE)}
            >
              Show more
            </Button>
          )}
        </Panel>
      )}
      {editing && (
        <MerchantDialog
          key={editing === "new" ? "new" : editing.id}
          merchant={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </SettingsPage>
  );
}
