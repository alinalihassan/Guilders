import type { Recurring } from "@guilders/api/types";
import { useState } from "react";

import { CadenceSelect } from "@/components/common/cadence-select";
import { DayField } from "@/components/common/day-field";
import { MerchantSelector } from "@/components/common/merchant-selector";
import { Segmented } from "@/components/common/segmented";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, inputTriggerStyles } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDialog } from "@/hooks/useDialog";
import { parseAmount } from "@/lib/csv";
import { today } from "@/lib/date-range";
import { currencyDigits } from "@/lib/money";
import { useAddRecurring } from "@/lib/queries/useInsights";
import { useUser } from "@/lib/queries/useUser";
import { cn } from "@/lib/utils";

/** For what is still to come. A payment that was made already is marked in its own panel. */
export function AddRecurringDialog() {
  const { isOpen, close } = useDialog("addRecurring");
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add recurring payment</DialogTitle>
          <DialogDescription>
            Paid it before? Open that transaction instead and choose how often it repeats.
          </DialogDescription>
        </DialogHeader>
        <RecurringForm onDone={close} />
      </DialogContent>
    </Dialog>
  );
}

function RecurringForm({ onDone }: { onDone: () => void }) {
  const { data: user } = useUser();
  const add = useAddRecurring();
  const [direction, setDirection] = useState<"out" | "in">("out");
  const [merchantId, setMerchantId] = useState<number>();
  const [amount, setAmount] = useState("");
  const [cadence, setCadence] = useState<Recurring["cadence"]>("yearly");
  const [date, setDate] = useState(today);
  const [tried, setTried] = useState(false);
  const currency = user?.currency ?? "EUR";
  const value = Math.abs(parseAmount(amount, { digits: currencyDigits(currency) }) ?? 0);

  const save = () => {
    setTried(true);
    if (!value || merchantId === undefined || add.isPending) return;
    add.mutate(
      {
        merchant_id: merchantId,
        amount: direction === "out" ? -value : value,
        currency,
        cadence,
        date,
      },
      { onSuccess: onDone },
    );
  };

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <Segmented
        label="Direction"
        value={direction}
        onChange={setDirection}
        options={[
          { value: "out", label: "Money out" },
          { value: "in", label: "Money in" },
        ]}
      />
      <div className="space-y-2">
        <Label>{direction === "out" ? "Paid to" : "From"}</Label>
        <MerchantSelector
          value={merchantId}
          onChange={setMerchantId}
          placeholder="Choose or type a name"
        />
        {tried && merchantId === undefined && (
          <p role="alert" className="text-destructive text-sm">
            Choose who it's {direction === "out" ? "paid to" : "from"}
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="min-w-0 space-y-2">
          <Label htmlFor="recurring-amount">Amount in {currency}</Label>
          <Input
            id="recurring-amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            className="tabular-nums"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
          {tried && !value && (
            <p role="alert" className="text-destructive text-sm">
              Enter an amount, such as 12.50
            </p>
          )}
        </div>
        <div className="min-w-0 space-y-2">
          <Label>How often</Label>
          <CadenceSelect value={cadence} onChange={setCadence} />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="recurring-day">Next payment</Label>
        <DayField
          id="recurring-day"
          day={date}
          onChange={setDate}
          className={cn(inputTriggerStyles, "cursor-pointer")}
        />
      </div>
      <DialogFooter>
        <Button type="submit" disabled={add.isPending}>
          {add.isPending ? "Adding" : "Add"}
        </Button>
      </DialogFooter>
    </form>
  );
}
