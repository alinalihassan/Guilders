import type { CreateAccount } from "@guilders/api/types";
import { useState } from "react";

import { Money } from "@/components/common/money";
import { Segmented } from "@/components/common/segmented";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { parseAmount } from "@/lib/csv";
import { useHousePrices, useHouseRegions } from "@/lib/queries/useMarket";

import { Change } from "./symbol-field";

const UNIT_DECIMALS = 8;
const FIRST_YEAR = 1995;
const THIS_YEAR = new Date().getFullYear();
const TODAY = new Date().toISOString().slice(0, 10);
const WOZ_YEARS = Array.from({ length: 10 }, (_, index) => String(THIS_YEAR - index));

/** State and fields for a Dutch home whose value follows what homes nearby sell for. */
export function useNewHouse() {
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("CBS:NL01");
  const [basis, setBasis] = useState<"paid" | "woz">("paid");
  const [amountText, setAmount] = useState("");
  const [bought, setBought] = useState("");
  const [wozYear, setWozYear] = useState(String(THIS_YEAR));
  const [showErrors, setShowErrors] = useState(false);

  // The value on a WOZ letter is the one of January 1st the year before.
  const date = basis === "woz" ? `${Number(wozYear) - 1}-01-01` : bought;
  const amount = parseAmount(amountText);
  const isDateValid = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= `${FIRST_YEAR}` && date <= TODAY;
  const { data: prices, isError } = useHousePrices(symbol, isDateValid ? date : null);
  const worth = prices && amount ? (amount * prices.index_now) / prices.index_then : null;

  const errors = {
    name: name.trim() ? null : "Give your home a name.",
    amount: amount == null || amount <= 0 ? "Enter a number, such as 385000." : null,
    date: isDateValid ? null : `Enter a date between ${FIRST_YEAR} and today.`,
  };

  return {
    name,
    setName,
    symbol,
    setSymbol,
    basis,
    setBasis,
    amountText,
    setAmount,
    bought,
    setBought,
    wozYear,
    setWozYear,
    amount,
    prices,
    worth,
    isError,
    errors: showErrors ? errors : { name: null, amount: null, date: null },
    submit: (): CreateAccount | null => {
      setShowErrors(true);
      if (errors.name || errors.amount || errors.date || !amount || !prices || !worth) return null;
      return {
        type: "asset" as CreateAccount["type"],
        subtype: "property" as CreateAccount["subtype"],
        name: name.trim().slice(0, 100),
        currency: "EUR",
        value: worth.toFixed(4),
        ticker: prices.symbol,
        units: (amount / prices.index_then).toFixed(UNIT_DECIMALS),
        cost: basis === "paid" ? String(amount) : null,
      };
    },
  };
}

export function HouseFields({ form }: { form: ReturnType<typeof useNewHouse> }) {
  const { errors, prices, worth, amount } = form;
  return (
    <div className="grid gap-5">
      <div className="grid items-start gap-5 sm:grid-cols-2 sm:gap-3">
        <div className="grid gap-2">
          <Label htmlFor="house-name">Name</Label>
          <Input
            id="house-name"
            value={form.name}
            onChange={(event) => form.setName(event.target.value)}
            placeholder="Our house"
            autoComplete="off"
            aria-invalid={!!errors.name}
          />
          {errors.name && <p className="text-destructive text-sm">{errors.name}</p>}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="house-region">Where is it?</Label>
          <HouseRegionSelect id="house-region" value={form.symbol} onChange={form.setSymbol} />
        </div>
      </div>
      <Segmented
        label="What to start from"
        value={form.basis}
        onChange={form.setBasis}
        options={[
          { value: "paid", label: "What you paid" },
          { value: "woz", label: "WOZ value" },
        ]}
      />
      <div className="grid grid-cols-2 items-start gap-3">
        <div className="grid gap-2">
          <Label htmlFor="house-amount">
            {form.basis === "paid" ? "You paid" : "WOZ value"}
            <span className="text-muted-foreground font-normal">, in EUR</span>
          </Label>
          <Input
            id="house-amount"
            value={form.amountText}
            onChange={(event) => form.setAmount(event.target.value)}
            placeholder="385000"
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={!!errors.amount}
          />
          {errors.amount && <p className="text-destructive text-sm">{errors.amount}</p>}
        </div>
        {form.basis === "paid" ? (
          <div className="grid gap-2">
            <Label htmlFor="house-date">Bought on</Label>
            <Input
              id="house-date"
              type="date"
              min={`${FIRST_YEAR}-01-01`}
              max={TODAY}
              value={form.bought}
              onChange={(event) => form.setBought(event.target.value)}
              aria-invalid={!!errors.date}
            />
            {errors.date && <p className="text-destructive text-sm">{errors.date}</p>}
          </div>
        ) : (
          <div className="grid gap-2">
            <Label htmlFor="house-woz">From the letter of</Label>
            <Select value={form.wozYear} onValueChange={form.setWozYear}>
              <SelectTrigger id="house-woz">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WOZ_YEARS.map((year) => (
                  <SelectItem key={year} value={year}>
                    {year}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      <p className="text-muted-foreground min-h-10 text-sm text-pretty" aria-live="polite">
        {form.isError ? (
          "House prices can't be reached right now. You can enter a value yourself."
        ) : worth != null && amount && prices ? (
          <>
            About <Money value={worth} currency="EUR" className="text-foreground font-medium" />{" "}
            today, <Change value={worth / amount - 1} /> since then. An estimate from what homes in
            this area sold for, updated every quarter.
          </>
        ) : (
          "Its value follows what homes in this area sell for, from Statistics Netherlands."
        )}
      </p>
    </div>
  );
}

export function HouseRegionSelect({
  id,
  value,
  onChange,
  className,
  none,
}: {
  id?: string;
  value: string;
  onChange: (symbol: string) => void;
  className?: string;
  /** Adds a way to follow nothing, under this name. Its value is empty. */
  none?: string;
}) {
  const { data: regions } = useHouseRegions();
  return (
    <Select value={value || "none"} onValueChange={(next) => onChange(next === "none" ? "" : next)}>
      <SelectTrigger id={id} className={className} aria-label={id ? undefined : "House prices"}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {none && <SelectItem value="none">{none}</SelectItem>}
        {regions?.map((region) => (
          <SelectItem key={region.symbol} value={region.symbol}>
            {region.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
