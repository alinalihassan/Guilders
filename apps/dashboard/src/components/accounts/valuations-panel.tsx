import type { Account } from "@guilders/api/types";
import { Plus, X } from "lucide-react";
import { useState } from "react";

import { DayField } from "@/components/common/day-field";
import { Money } from "@/components/common/money";
import { Panel } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input, inputTriggerStyles } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseAmount } from "@/lib/csv";
import { formatDay, today } from "@/lib/date-range";
import { currencyDigits } from "@/lib/money";
import { useRemoveValuation, useSaveValuation, useValuations } from "@/lib/queries/useInvestments";
import { cn } from "@/lib/utils";

/** Houses, cars and the like, which are worth what their owner says. */
function takesValuations(account: Account): boolean {
  const isOwnThing =
    account.subtype === "property" ||
    account.subtype === "vehicle" ||
    (account.subtype === "brokerage" && !account.children?.length && Number(account.value) !== 0);
  const isPriced = !!account.ticker?.trim() && Number(account.units) > 0;
  return isOwnThing && !isPriced && account.institution_connection_id == null;
}

export function ValuationsPanel({ account }: { account: Account }) {
  const shown = takesValuations(account);
  const { data: valuations } = useValuations(account.id, shown);
  const { mutate: remove, isPending, variables } = useRemoveValuation(account.id);
  if (!shown || !valuations) return null;

  return (
    <Panel title="What it was worth" action={<AddValuation account={account} />}>
      {valuations.length ? (
        <ul className="-my-1.5">
          {valuations.map((item, index) => {
            const before = valuations[index + 1];
            const change = before && Number(item.value) - Number(before.value);
            return (
              <li key={item.date} className="group flex min-h-10 items-center gap-3 text-sm">
                <span className="text-muted-foreground flex-1">
                  {formatDay(item.date, { year: true })}
                </span>
                {!!change && (
                  <Money
                    value={change}
                    currency={account.currency}
                    signed
                    className="text-muted-foreground text-xs"
                  />
                )}
                <Money
                  value={Number(item.value)}
                  currency={account.currency}
                  className="font-medium"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground -mr-2 size-8 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 md:aria-busy:opacity-100"
                  aria-label={`Remove the value of ${formatDay(item.date, { year: true })}`}
                  pending={isPending && variables === item.date}
                  onClick={() => remove(item.date)}
                >
                  <X />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm text-pretty">
          Add what you paid for it, or an earlier estimate, and the history above follows.
        </p>
      )}
    </Panel>
  );
}

function AddValuation({ account }: { account: Account }) {
  const [open, setOpen] = useState(false);
  const { mutate: save, isPending, error, reset } = useSaveValuation(account.id);
  const [day, setDay] = useState(today);
  const [amount, setAmount] = useState("");
  const [tried, setTried] = useState(false);
  const value = parseAmount(amount, { digits: currencyDigits(account.currency) });
  const problem = tried && value == null ? "Enter an amount, such as 250000." : error?.message;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        setDay(today());
        setAmount("");
        setTried(false);
        reset();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus />
          Add
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>What was it worth?</DialogTitle>
          <DialogDescription>
            A value for today also changes what {account.name} is worth now.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (value == null || isPending) return;
            save({ date: day, value: String(value) }, { onSuccess: () => setOpen(false) });
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="valuation-value">Value in {account.currency}</Label>
            <Input
              id="valuation-value"
              autoFocus
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              className="tabular-nums"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              aria-invalid={!!problem}
            />
            {problem && (
              <p role="alert" className="text-destructive text-sm">
                {problem}
              </p>
            )}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="valuation-day">On</Label>
            <DayField
              id="valuation-day"
              day={day}
              onChange={setDay}
              className={cn(inputTriggerStyles, "cursor-pointer")}
            />
          </div>
          <DialogFooter>
            <Button type="submit" pending={isPending}>
              {isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
