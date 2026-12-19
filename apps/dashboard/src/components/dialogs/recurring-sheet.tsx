import type { Recurring } from "@guilders/api/types";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, X } from "lucide-react";

import { CadenceSelect } from "@/components/common/cadence-select";
import { CategoryColorIcon } from "@/components/common/category-color-icon";
import { DayField } from "@/components/common/day-field";
import { InlineNumber, QUIET } from "@/components/common/inline-fields";
import { Money, useMoneyText } from "@/components/common/money";
import { RecurringLogo } from "@/components/common/recurring-logo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDialog } from "@/hooks/useDialog";
import { formatDay, today } from "@/lib/date-range";
import { currencyDigits } from "@/lib/money";
import { useCategories } from "@/lib/queries/useCategories";
import { useChangeRecurring, useDecideRecurring, useRecurring } from "@/lib/queries/useInsights";
import { useMerchants } from "@/lib/queries/useMerchants";
import { CADENCE_LABEL, daysUntil, priceChange } from "@/lib/recurring";
import { cn } from "@/lib/utils";

/** One bill, subscription or salary: what it costs, when it's next, and what it was before. */
export function RecurringSheet() {
  const { isOpen, data, close } = useDialog("recurring");
  const { data: recurring } = useRecurring();
  const item = recurring?.find((candidate) => candidate.key === data?.id);

  return (
    <Sheet open={isOpen && !!item} onOpenChange={(open) => !open && close()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        {item && <Details item={item} onClose={close} />}
      </SheetContent>
    </Sheet>
  );
}

function Details({ item, onClose }: { item: Recurring; onClose: () => void }) {
  const { data: merchants } = useMerchants();
  const { data: categories } = useCategories();
  const { mutate: decide } = useDecideRecurring();
  const { mutate: changePlan } = useChangeRecurring();
  const planId = item.plan_id;
  // Without a payment to go by, what the user typed is all there is.
  const isTyped = planId != null && !item.history.length;
  const merchant = merchants?.find((candidate) => candidate.id === item.merchant_id);
  const category = categories?.find((candidate) => candidate.id === item.category_id);
  const name = merchant?.name ?? "Unknown";
  const change = priceChange(item);
  const yearAgo = `${Number(today().slice(0, 4)) - 1}${today().slice(4)}`;
  const lastYear = item.history.filter((payment) => payment.date > yearAgo);
  const dismiss = () => {
    decide({ keys: [item.key], status: "dismissed" });
    onClose();
  };
  const yearTotal = lastYear.reduce((sum, payment) => sum + payment.amount, 0);

  return (
    <>
      <div className="flex items-center gap-3 pr-8">
        <RecurringLogo item={item} className="size-12 text-lg" />
        <div className="min-w-0">
          <SheetTitle className="truncate">{name}</SheetTitle>
          <SheetDescription>{CADENCE_LABEL[item.cadence]}</SheetDescription>
        </div>
      </div>

      {item.status === "detected" && (
        <div className="bg-attention/[0.08] mt-6 rounded-lg p-3">
          <p className="px-1 text-sm">
            Found from {item.occurrences} payments that follow a pattern. Does it repeat?
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button size="sm" onClick={() => decide({ keys: [item.key], status: "confirmed" })}>
              <Check />
              Yes
            </Button>
            <Button size="sm" variant="outline" onClick={dismiss}>
              <X />
              No
            </Button>
          </div>
        </div>
      )}

      {item.missed_date && (
        <div className="bg-attention/[0.08] mt-6 rounded-lg p-3">
          <p className="px-1 text-sm text-pretty">
            Expected {formatDay(item.missed_date)}, but no payment like it came in. Is it cancelled?
          </p>
          <Button size="sm" variant="outline" className="mt-3" onClick={dismiss}>
            <X />
            Yes, stop tracking
          </Button>
        </div>
      )}

      <div className="mt-8">
        <p className="text-3xl font-semibold tracking-tight">
          {isTyped ? (
            <InlineNumber
              value={Math.abs(item.last_amount)}
              label={`the amount in ${item.currency}`}
              decimals={currencyDigits(item.currency)}
              positive
              className="-mx-2"
              onSave={(value) =>
                changePlan({ id: planId, amount: item.last_amount < 0 ? -value : value })
              }
            >
              <Money value={item.last_amount} currency={item.currency} smallCents />
            </InlineNumber>
          ) : (
            <Money value={item.last_amount} currency={item.currency} smallCents />
          )}
        </p>
        <p className="text-muted-foreground mt-1 text-sm">
          {item.amount < 0 ? "Next payment" : "Expected"} {daysUntil(item.next_date)},{" "}
          {formatDay(item.next_date, { weekday: true })}
        </p>
        {change && (
          <p
            className={cn(
              "mt-3 text-sm",
              change.difference < 0 ? "text-attention" : "text-positive",
            )}
          >
            {item.amount < 0 === change.difference < 0 ? "Up" : "Down"}{" "}
            <Money value={Math.abs(change.difference)} currency={item.currency} /> from the usual{" "}
            <Money value={Math.abs(item.amount)} currency={item.currency} />.
          </p>
        )}
      </div>

      {item.history.length > 1 && <History item={item} />}

      <dl className="mt-6 divide-y border-y text-sm">
        {planId != null && (
          <Row label="Repeats">
            <CadenceSelect
              className={cn(QUIET, "-mr-2 w-auto [&>svg]:hidden")}
              value={item.cadence}
              onChange={(cadence) => changePlan({ id: planId, cadence })}
            />
          </Row>
        )}
        {isTyped && (
          <Row label="Next payment">
            <DayField
              className="hover:bg-muted focus-visible:ring-ring -mr-2 h-9 cursor-pointer rounded-md px-2 outline-none focus-visible:ring-2"
              day={item.next_date}
              onChange={(date) => changePlan({ id: planId, date })}
            />
          </Row>
        )}
        {lastYear.length > 0 && (
          <Row label="Last 12 months">
            <Money value={Math.abs(yearTotal)} currency={item.currency} /> in {lastYear.length}{" "}
            {lastYear.length === 1 ? "payment" : "payments"}
          </Row>
        )}
        {item.cadence !== "monthly" && (
          <Row label="Per month">
            <Money value={Math.abs(item.monthly_amount)} currency={item.currency} />
          </Row>
        )}
        {item.history[0] && <Row label="Since">{formatDay(item.history[0].date)}</Row>}
        {category && (
          <Row label="Category">
            <span className="inline-flex items-center gap-2">
              <CategoryColorIcon category={category} />
              {category.name}
            </span>
          </Row>
        )}
      </dl>

      {!isTyped && (
        <Button variant="outline" className="mt-6 w-full justify-between" asChild>
          <Link to="/transactions" search={{ merchant: item.merchant_id }} onClick={onClose}>
            See all payments
            <ArrowRight />
          </Link>
        </Button>
      )}
      {item.status === "confirmed" && !item.missed_date && (
        <Button variant="ghost" className="text-muted-foreground mt-2 w-full" onClick={dismiss}>
          <X />
          {planId != null ? "Stop tracking" : "Not recurring"}
        </Button>
      )}
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

function History({ item }: { item: Recurring }) {
  const moneyText = useMoneyText();
  const payments = item.history.slice(-12);
  const top = Math.max(...payments.map((payment) => Math.abs(payment.amount)), 0.01);
  const color = item.amount < 0 ? "bg-chart-spending" : "bg-chart-income";

  return (
    <div className="mt-6">
      <div className="flex h-24 items-end gap-1 border-b">
        {payments.map((payment, index) => (
          <Tooltip key={`${payment.date}-${index}`}>
            <TooltipTrigger asChild>
              <div className="group/bar flex h-full flex-1 items-end justify-center">
                <div
                  className={cn(
                    "w-full max-w-7 rounded-t-[4px] transition-opacity group-hover/bar:opacity-100",
                    color,
                    index === payments.length - 1 ? "opacity-100" : "opacity-45",
                  )}
                  style={{ height: `${Math.max((Math.abs(payment.amount) / top) * 100, 3)}%` }}
                />
              </div>
            </TooltipTrigger>
            <TooltipContent>
              {moneyText(Math.abs(payment.amount), item.currency)} on{" "}
              {formatDay(payment.date, { year: true })}
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
      <div className="text-muted-foreground mt-1.5 flex justify-between text-xs">
        <span>{payments[0] && formatDay(payments[0].date)}</span>
        {payments.length > 1 && <span>{formatDay(payments.at(-1)!.date)}</span>}
      </div>
    </div>
  );
}
