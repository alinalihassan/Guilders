import type { Merchant, Recurring } from "@guilders/api/types";
import { createFileRoute } from "@tanstack/react-router";
import { CalendarSync, Check, CheckCheck, ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import { type ReactNode, useState } from "react";

import { EmptyState, ErrorState } from "@/components/common/empty-state";
import { Money } from "@/components/common/money";
import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { RecurringLogo } from "@/components/common/recurring-logo";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton, TextSkeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDialog } from "@/hooks/useDialog";
import { formatDay, formatMonth, fromDay, today, toDay } from "@/lib/date-range";
import { recurringOptions, useDecideRecurring, useRecurring } from "@/lib/queries/useInsights";
import { useMerchants } from "@/lib/queries/useMerchants";
import { useUser } from "@/lib/queries/useUser";
import {
  CADENCE_LABEL,
  daysUntil,
  type Occurrence,
  occurrencesIn,
  priceChange,
  renewingSoon,
} from "@/lib/recurring";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/(pages)/(protected)/recurring/")({
  head: () => ({ meta: [{ title: "Recurring · Guilders" }] }),
  loader: ({ context }) => {
    if (typeof document === "undefined") return;
    void context.queryClient.prefetchQuery(recurringOptions);
  },
  component: RecurringPage,
});

type Item = Recurring & { merchant?: Merchant };

function RecurringPage() {
  const { data, isLoading, isError, refetch } = useRecurring();
  const { data: merchants } = useMerchants();
  const { data: user } = useUser();
  const { open: openImport } = useDialog("import");
  const { open: add } = useDialog("addRecurring");
  const currency = user?.currency ?? "EUR";

  const items: Item[] = (data ?? []).map((item) => ({
    ...item,
    merchant: merchants?.find((merchant) => merchant.id === item.merchant_id),
  }));
  const biggestFirst = items.toSorted(
    (a, b) => Math.abs(b.monthly_converted) - Math.abs(a.monthly_converted),
  );
  const bills = biggestFirst.filter((item) => item.amount < 0 && item.cadence !== "yearly");
  // For these it matters most when they renew, after the ones that should have.
  const yearly = items
    .filter((item) => item.amount < 0 && item.cadence === "yearly")
    .toSorted((a, b) => (a.missed_date ?? a.next_date).localeCompare(b.missed_date ?? b.next_date));
  const income = biggestFirst.filter((item) => item.amount > 0);
  const perMonth = (list: Item[]) => list.reduce((sum, item) => sum - item.monthly_converted, 0);
  const total = perMonth(bills) + perMonth(yearly);

  return (
    <>
      <PageHeader
        title="Recurring"
        description={
          isLoading ? (
            <TextSkeleton>About €1,000 a month, €10,000 a year</TextSkeleton>
          ) : (
            total > 0 && (
              <>
                About <Money value={total} currency={currency} cents="auto" /> a month,{" "}
                <Money value={total * 12} currency={currency} cents="auto" /> a year
              </>
            )
          )
        }
      >
        <Button variant="outline" onClick={() => add()}>
          <Plus />
          Add
        </Button>
      </PageHeader>
      {isError ? (
        <ErrorState what="your recurring payments" onRetry={refetch} />
      ) : isLoading ? (
        <Skeleton className="h-[560px] rounded-xl" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={CalendarSync}
          title="Nothing recurring yet"
          description="Bills, subscriptions and salary show up once they've repeated a few times. Add one yourself if it's new or paid once a year."
        >
          <Button onClick={() => openImport({})}>Import a statement</Button>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-5">
          <Calendar items={items} currency={currency} />
          <Panel
            title="Bills and subscriptions"
            action={
              <p className="text-muted-foreground text-sm">
                <Money
                  value={perMonth(bills)}
                  currency={currency}
                  cents="auto"
                  className="text-foreground font-medium"
                />{" "}
                a month
              </p>
            }
          >
            {bills.length ? (
              <RecurringList items={bills} />
            ) : (
              <p className="text-muted-foreground py-6 text-center text-sm">No bills found.</p>
            )}
          </Panel>
          <Panel
            title="Yearly"
            action={
              yearly.length > 0 && (
                <p className="text-muted-foreground text-sm">
                  <Money
                    value={perMonth(yearly) * 12}
                    currency={currency}
                    cents="auto"
                    className="text-foreground font-medium"
                  />{" "}
                  a year
                </p>
              )
            }
          >
            {yearly.length ? (
              <RecurringList items={yearly} />
            ) : (
              <p className="text-muted-foreground py-6 text-center text-sm text-balance">
                No yearly payments yet. Open a transaction and set Repeats to “Every year”, or add
                one that's still to come.
              </p>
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

/** What still needs an answer comes first, with the answers next to it. */
function RecurringList({ items }: { items: Item[] }) {
  const { mutate: decide } = useDecideRecurring();
  const waiting = items.filter((item) => item.status === "detected");
  const confirmed = items.filter((item) => item.status === "confirmed");
  return (
    <div className="grid grid-cols-1 gap-5">
      {waiting.length > 0 && (
        <section className="bg-attention/[0.06] -mx-2 rounded-lg pb-1">
          <div className="flex min-h-11 items-center justify-between gap-3 pr-1 pl-2">
            <h3 className="flex items-center gap-2 text-sm font-medium">
              <span className="bg-attention size-2 rounded-full" aria-hidden />
              {waiting.length === 1 ? "Does this repeat?" : `Do these ${waiting.length} repeat?`}
            </h3>
            {waiting.length > 1 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  decide({ keys: waiting.map((item) => item.key), status: "confirmed" })
                }
              >
                <CheckCheck />
                Yes, all
              </Button>
            )}
          </div>
          <ul>
            {waiting.map((item) => (
              <RecurringRow
                key={item.key}
                item={item}
                onAnswer={(status) => decide({ keys: [item.key], status })}
              />
            ))}
          </ul>
        </section>
      )}
      {confirmed.length > 0 && (
        <section className="-mx-2">
          {waiting.length > 0 && (
            <h3 className="text-muted-foreground px-2 pb-1 text-xs font-medium">Confirmed</h3>
          )}
          <ul>
            {confirmed.map((item) => (
              <RecurringRow key={item.key} item={item} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function RecurringRow({
  item,
  onAnswer,
}: {
  item: Item;
  onAnswer?: (status: "confirmed" | "dismissed") => void;
}) {
  const { open } = useDialog("recurring");
  const change = priceChange(item);
  const name = item.merchant?.name ?? "Unknown";
  return (
    <li className="hover:bg-muted/70 flex items-center rounded-lg pr-1 transition-colors">
      <button
        type="button"
        onClick={() => open({ id: item.key })}
        className="focus-visible:ring-ring flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left text-sm outline-none focus-visible:ring-2"
      >
        <RecurringLogo item={item} className="size-9" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{name}</span>
          <span className="text-muted-foreground block truncate text-xs">
            {item.missed_date ? (
              <span className="text-attention">
                Expected {formatDay(item.missed_date)}, not seen since
              </span>
            ) : item.cadence === "yearly" ? (
              `${item.amount < 0 ? "Renews" : "Next"} ${formatDay(item.next_date)}, ${daysUntil(item.next_date)}`
            ) : (
              <>
                {CADENCE_LABEL[item.cadence]}
                <span className="max-sm:hidden">, next {formatDay(item.next_date)}</span>
              </>
            )}
          </span>
        </span>
        {renewingSoon([item]).length > 0 && (
          <span className="text-attention bg-attention/10 rounded-full px-2 py-0.5 text-xs font-medium max-sm:hidden">
            Renews soon
          </span>
        )}
        {change && item.amount < 0 && change.difference < 0 && (
          <span className="text-attention bg-attention/10 rounded-full px-2 py-0.5 text-xs font-medium max-sm:hidden">
            Up <Money value={-change.difference} currency={item.currency} />
          </span>
        )}
        <Money value={item.last_amount} currency={item.currency} signed className="font-medium" />
      </button>
      {onAnswer && (
        <span className="flex shrink-0">
          <Answer tip="Yes, this repeats">
            <Button
              variant="ghost"
              size="icon"
              className="text-positive hover:bg-positive/10 hover:text-positive size-9"
              aria-label={`Yes, ${name} repeats`}
              onClick={() => onAnswer("confirmed")}
            >
              <Check />
            </Button>
          </Answer>
          <Answer tip="Not recurring">
            <Button
              variant="ghost"
              size="icon"
              className="text-muted-foreground size-9"
              aria-label={`${name} isn't recurring`}
              onClick={() => onAnswer("dismissed")}
            >
              <X />
            </Button>
          </Answer>
        </span>
      )}
    </li>
  );
}

function Answer({ tip, children }: { tip: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type Entry = Occurrence & { item: Item };

function Calendar({ items, currency }: { items: Item[]; currency: string }) {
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

  const entries: Entry[] = items.flatMap((item) =>
    occurrencesIn(item, month).map((occurrence) => ({ ...occurrence, item })),
  );
  const byDay = Map.groupBy(entries, (entry) => entry.day);
  // Amounts are in the payment's own currency; the monthly figure has the converted one.
  const total = (paid: boolean) =>
    -sumOf(entries.filter((entry) => entry.paid === paid && entry.amount < 0));
  const paid = total(true);
  const left = total(false);

  const summary = (
    <>
      {left > 0 && (
        <>
          <Money
            value={left}
            currency={currency}
            cents="auto"
            className="text-foreground font-medium"
          />{" "}
          still to pay
        </>
      )}
      {left > 0 && paid > 0 && ", "}
      {paid > 0 && (
        <>
          <Money value={paid} currency={currency} cents="auto" /> paid
        </>
      )}
    </>
  );

  return (
    <Panel
      title={formatMonth(month)}
      action={
        <div className="flex items-center gap-1">
          <p className="text-muted-foreground mr-2 text-sm max-sm:hidden">{summary}</p>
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
      {(left > 0 || paid > 0) && (
        <p className="text-muted-foreground -mt-3 mb-4 text-sm sm:hidden">{summary}</p>
      )}
      <div className="text-muted-foreground grid grid-cols-7 pb-2 text-center text-xs">
        {WEEKDAYS.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="bg-border grid grid-cols-7 gap-px overflow-hidden rounded-lg border">
        {cells.map((day, index) => (
          <CalendarDay
            key={day ?? `empty-${index}`}
            day={day}
            currency={currency}
            entries={byDay.get(day ?? "") ?? []}
          />
        ))}
      </div>
    </Panel>
  );
}

function sumOf(entries: Entry[]): number {
  return entries.reduce((sum, { item, amount }) => {
    const rate = item.monthly_amount ? item.monthly_converted / item.monthly_amount : 1;
    return sum + amount * rate;
  }, 0);
}

const SHOWN = 3;

function CalendarDay({
  day,
  entries,
  currency,
}: {
  day: string | null;
  entries: Entry[];
  currency: string;
}) {
  const { open } = useDialog("recurring");
  const [listOpen, setListOpen] = useState(false);
  if (!day) return <div className="bg-card min-h-16 sm:min-h-[92px]" />;

  const isToday = day === today();
  const isPast = day < today();
  return (
    <div
      className={cn(
        "bg-card relative min-h-16 p-1.5 transition-colors sm:min-h-[92px]",
        entries.length > 0 && "hover:bg-muted/60",
      )}
    >
      {entries.length > 0 && (
        // The whole day opens the list; the logos on top go straight to one payment.
        <Popover open={listOpen} onOpenChange={setListOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`${formatDay(day)}: ${entries.map(({ item }) => item.merchant?.name).join(", ")}`}
              className="focus-visible:ring-ring absolute inset-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset"
            />
          </PopoverTrigger>
          <PopoverContent className="w-80 p-1.5">
            <p className="text-muted-foreground px-2 pt-1.5 pb-1 text-xs font-medium">
              {formatDay(day, { weekday: true })}
            </p>
            {entries.map((entry) => (
              <button
                key={entry.item.key}
                type="button"
                onClick={() => {
                  setListOpen(false);
                  open({ id: entry.item.key });
                }}
                className="hover:bg-muted focus-visible:bg-muted flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-left text-sm transition-colors outline-none"
              >
                <RecurringLogo item={entry.item} className="size-8" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{entry.item.merchant?.name}</span>
                  <span className="text-muted-foreground block text-xs">
                    {entry.paid ? "Paid" : "Expected"}
                  </span>
                </span>
                <Money value={entry.amount} currency={entry.item.currency} signed />
                <ChevronRight className="text-muted-foreground size-3.5" />
              </button>
            ))}
          </PopoverContent>
        </Popover>
      )}
      <span
        className={cn(
          "pointer-events-none relative flex size-6 items-center justify-center rounded-full text-xs tabular-nums",
          isToday
            ? "bg-primary text-primary-foreground font-medium"
            : isPast
              ? "text-muted-foreground"
              : "text-foreground",
        )}
      >
        {Number(day.slice(8))}
      </span>
      {entries.length > 0 && (
        <Money
          value={sumOf(entries)}
          currency={currency}
          cents="auto"
          signed
          className="text-muted-foreground pointer-events-none absolute top-2.5 right-2.5 text-xs max-lg:hidden"
        />
      )}
      <span className="pointer-events-none relative mt-1 flex flex-wrap gap-1">
        {entries.slice(0, SHOWN).map((entry) => (
          <Tooltip key={entry.item.key}>
            <TooltipTrigger asChild>
              <button
                type="button"
                tabIndex={-1}
                aria-label={entry.item.merchant?.name}
                onClick={() => open({ id: entry.item.key })}
                className="relative cursor-pointer rounded-full transition-transform duration-150 hover:scale-110 sm:pointer-events-auto"
              >
                <RecurringLogo
                  item={entry.item}
                  className={cn(
                    "size-5 text-[10px] sm:size-8 sm:text-xs",
                    entry.paid && "opacity-60",
                  )}
                />
                {entry.paid && (
                  <span className="bg-positive text-background absolute -right-0.5 -bottom-0.5 hidden size-3.5 items-center justify-center rounded-full sm:flex">
                    <Check className="size-2.5" strokeWidth={3.5} />
                  </span>
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent>
              {entry.item.merchant?.name},{" "}
              <Money value={Math.abs(entry.amount)} currency={entry.item.currency} />
            </TooltipContent>
          </Tooltip>
        ))}
        {entries.length > SHOWN && (
          <span className="text-muted-foreground self-center text-xs">
            +{entries.length - SHOWN}
          </span>
        )}
      </span>
    </div>
  );
}
