import type { Merchant, Recurring } from "@guilders/api/types";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarSync, Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useState } from "react";

import { EmptyState, ErrorState } from "@/components/common/empty-state";
import { MerchantLogo } from "@/components/common/merchant-logo";
import { Money } from "@/components/common/money";
import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { useDialog } from "@/hooks/useDialog";
import { formatDay, formatMonth, fromDay, today, toDay } from "@/lib/date-range";
import { useDecideRecurring, useRecurring } from "@/lib/queries/useInsights";
import { useMerchants } from "@/lib/queries/useMerchants";
import { useUser } from "@/lib/queries/useUser";
import { CADENCE_LABEL, expectedDays } from "@/lib/recurring";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/(pages)/(protected)/recurring/")({
  head: () => ({ meta: [{ title: "Recurring · Guilders" }] }),
  component: RecurringPage,
});

type Item = Recurring & { merchant?: Merchant };

function RecurringPage() {
  const { data, isLoading, isError, refetch } = useRecurring();
  const { data: merchants } = useMerchants();
  const { data: user } = useUser();
  const { open: openImport } = useDialog("import");
  const currency = user?.currency ?? "EUR";

  const items: Item[] = (data ?? []).map((item) => ({
    ...item,
    merchant: merchants?.find((merchant) => merchant.id === item.merchant_id),
  }));
  const biggestFirst = items.toSorted(
    (a, b) => Math.abs(b.monthly_converted) - Math.abs(a.monthly_converted),
  );
  const bills = biggestFirst.filter((item) => item.amount < 0);
  const income = biggestFirst.filter((item) => item.amount > 0);
  const monthly = bills.reduce((sum, item) => sum - item.monthly_converted, 0);

  return (
    <>
      <PageHeader title="Recurring" />
      {isError ? (
        <ErrorState what="your recurring payments" onRetry={refetch} />
      ) : isLoading ? (
        <Skeleton className="h-[560px] rounded-xl" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={CalendarSync}
          title="Nothing recurring yet"
          description="Bills, subscriptions and salary show up once they've repeated a few times. A few months of statements is usually enough."
        >
          <Button onClick={() => openImport({})}>Import a statement</Button>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-5">
          <Calendar items={items} />
          <Panel
            title="Bills and subscriptions"
            action={
              <p className="text-muted-foreground text-sm">
                About{" "}
                <Money
                  value={monthly}
                  currency={currency}
                  cents="auto"
                  className="text-foreground font-medium"
                />{" "}
                a month, <Money value={monthly * 12} currency={currency} cents="auto" /> a year
              </p>
            }
          >
            {bills.length ? (
              <RecurringList items={bills} />
            ) : (
              <p className="text-muted-foreground py-6 text-center text-sm">No bills found.</p>
            )}
          </Panel>
          {income.length > 0 && (
            <Panel title="Income">
              <RecurringList items={income} />
            </Panel>
          )}
        </div>
      )}
    </>
  );
}

function RecurringList({ items }: { items: Item[] }) {
  const { mutate: decide } = useDecideRecurring();
  return (
    <ul className="divide-y">
      {items.map((item) => (
        <li key={item.key} className="flex items-center gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
          <MerchantLogo
            key={item.merchant?.logo_url}
            name={item.merchant?.name ?? ""}
            logoUrl={item.merchant?.logo_url}
            className="size-9"
          />
          <div className="min-w-0 flex-1">
            <Link
              to="/transactions"
              search={{ merchant: item.merchant_id }}
              className="focus-visible:ring-ring block truncate rounded font-medium outline-none hover:underline focus-visible:ring-2"
            >
              {item.merchant?.name ?? "Unknown"}
            </Link>
            <span className="text-muted-foreground text-xs">
              {CADENCE_LABEL[item.cadence]},{" "}
              <span className="whitespace-nowrap">next {formatDay(item.next_date)}</span>
            </span>
          </div>
          <div className="text-right">
            <Money
              value={item.last_amount}
              currency={item.currency}
              signed
              className="font-medium"
            />
            {priceWentUp(item) && (
              <span className="text-attention block text-xs">
                Usually <Money value={Math.abs(item.amount)} currency={item.currency} />
              </span>
            )}
          </div>
          <div className="flex justify-end max-sm:-mr-2 sm:w-[76px] sm:gap-1">
            {item.status === "detected" && (
              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground hover:text-positive size-9 max-sm:size-8"
                title="Yes, this repeats"
                aria-label={`Keep ${item.merchant?.name} as recurring`}
                onClick={() => decide({ key: item.key, status: "confirmed" })}
              >
                <Check />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="text-muted-foreground size-9 max-sm:size-8"
              title="Not recurring"
              aria-label={`${item.merchant?.name} isn't recurring`}
              onClick={() => decide({ key: item.key, status: "dismissed" })}
            >
              <X />
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function priceWentUp(item: Recurring): boolean {
  return item.amount < 0 && item.last_amount < item.amount * 1.05 - 0.2;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function Calendar({ items }: { items: Item[] }) {
  const [month, setMonth] = useState(today().slice(0, 7));
  const first = fromDay(`${month}-01`);
  const move = (by: number) =>
    setMonth(toDay(new Date(first.getFullYear(), first.getMonth() + by, 1, 12)).slice(0, 7));
  const isCurrent = month === today().slice(0, 7);

  // Six-week grids jump around, so only show the weeks this month needs.
  const offset = (first.getDay() + 6) % 7;
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((offset + length) / 7) * 7 }, (_, index) => {
    const number = index - offset + 1;
    return number >= 1 && number <= length ? `${month}-${String(number).padStart(2, "0")}` : null;
  });
  const byDay = new Map<string, Item[]>();
  for (const item of items) {
    for (const day of expectedDays(item, month)) {
      byDay.set(day, [...(byDay.get(day) ?? []), item]);
    }
  }

  return (
    <Panel
      title={formatMonth(month)}
      action={
        <div className="flex gap-1">
          {!isCurrent && (
            <Button variant="ghost" size="sm" onClick={() => setMonth(today().slice(0, 7))}>
              Today
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="size-9"
            onClick={() => move(-1)}
            disabled={isCurrent}
            aria-label="Previous month"
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-9"
            onClick={() => move(1)}
            aria-label="Next month"
          >
            <ChevronRight />
          </Button>
        </div>
      }
    >
      <div className="text-muted-foreground grid grid-cols-7 pb-2 text-center text-xs">
        {WEEKDAYS.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="bg-border grid grid-cols-7 gap-px overflow-hidden rounded-lg border">
        {cells.map((day, index) => (
          <CalendarDay key={day ?? `empty-${index}`} day={day} items={byDay.get(day ?? "") ?? []} />
        ))}
      </div>
    </Panel>
  );
}

function CalendarDay({ day, items }: { day: string | null; items: Item[] }) {
  if (!day) return <div className="bg-muted/60 min-h-16 sm:min-h-20" />;
  const isToday = day === today();
  const content = (
    <>
      <span
        className={cn(
          "flex size-6 items-center justify-center rounded-full text-xs tabular-nums",
          isToday ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground",
        )}
      >
        {Number(day.slice(8))}
      </span>
      <span className="mt-1 flex flex-wrap gap-1">
        {items.slice(0, 3).map((item) => (
          <MerchantLogo
            key={item.key}
            name={item.merchant?.name ?? ""}
            logoUrl={item.merchant?.logo_url}
            className="size-5 text-[10px] sm:size-7 sm:text-xs"
          />
        ))}
        {items.length > 3 && (
          <span className="text-muted-foreground self-center text-xs">+{items.length - 3}</span>
        )}
      </span>
    </>
  );
  if (!items.length) return <div className="bg-card min-h-16 p-1.5 sm:min-h-20">{content}</div>;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${formatDay(day)}: ${items.map((item) => item.merchant?.name).join(", ")}`}
          className="bg-card hover:bg-muted focus-visible:ring-ring flex min-h-16 cursor-pointer flex-col items-start p-1.5 outline-none focus-visible:ring-2 focus-visible:ring-inset sm:min-h-20"
        >
          {content}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3">
        <p className="mb-2 text-sm font-medium">{formatDay(day, { weekday: true })}</p>
        <ul className="grid gap-2 text-sm">
          {items.map((item) => (
            <li key={item.key} className="flex items-center gap-2">
              <MerchantLogo
                name={item.merchant?.name ?? ""}
                logoUrl={item.merchant?.logo_url}
                className="size-6 text-xs"
              />
              <span className="min-w-0 flex-1 truncate">{item.merchant?.name}</span>
              <Money value={item.last_amount} currency={item.currency} signed />
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
