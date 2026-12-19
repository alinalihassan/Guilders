import type { CreateAccount } from "@guilders/api/types";
import { createElement, useState } from "react";

import { CurrencySelect } from "@/components/common/currency-select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  type AccountSubtype,
  accountSubtypeLabels,
  accountSubtypes,
  canFollowHousePrices,
} from "@/lib/account-types";
import { parseAmount } from "@/lib/csv";
import { currencyDigits } from "@/lib/money";
import { cn } from "@/lib/utils";

import { accountSubtypeIcon } from "./account-icon";
import { HoldingFields, useNewHolding } from "./holding-fields";
import { HouseFields, useNewHouse } from "./house-fields";

const VALUE_LABEL: Partial<Record<AccountSubtype, string>> = {
  depository: "Balance today",
  creditcard: "What you owe today",
  loan: "What you still owe",
};

const NAME_EXAMPLE: Record<AccountSubtype, string> = {
  depository: "Everyday account",
  brokerage: "Trading 212",
  crypto: "Hardware wallet",
  property: "Our house",
  vehicle: "Car",
  creditcard: "Visa",
  loan: "Mortgage",
  stock: "Company shares",
};

/** State and fields for a new account. Shared by the dialog and the first-run setup. */
export function useNewAccount(defaultCurrency: string, country?: string | null) {
  const [subtype, setSubtype] = useState<AccountSubtype>("depository");
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [chosenCurrency, setCurrency] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const currency = chosenCurrency ?? defaultCurrency;
  const amount = value.trim() === "" ? 0 : parseAmount(value, { digits: currencyDigits(currency) });
  // What can follow a price by itself. Homes only where there are open figures for them.
  const followable =
    subtype === "crypto" ||
    subtype === "stock" ||
    (subtype === "property" && canFollowHousePrices({ country, currency: defaultCurrency }));
  const holding = useNewHolding(defaultCurrency);
  const house = useNewHouse();
  // Something without a market price, such as shares in a private company.
  const [byHand, setByHand] = useState(false);
  const errors = {
    name: name.trim() ? null : "Give the account a name.",
    value: amount == null ? "Enter a number, such as 1250.50." : null,
  };

  return {
    subtype,
    setSubtype: (next: AccountSubtype) => {
      if (next !== subtype) holding.reset();
      setSubtype(next);
    },
    holding,
    house,
    followable,
    /** Picked from the market instead of typed in. */
    market: !byHand && followable ? subtype : null,
    byHand,
    setByHand,
    name,
    setName,
    value,
    setValue,
    currency,
    setCurrency,
    errors: showErrors ? errors : { name: null, value: null },
    /** The account to create, or null when something still needs fixing. */
    submit: (): CreateAccount | null => {
      if (followable && !byHand) {
        return subtype === "property" ? house.submit() : holding.submit();
      }
      setShowErrors(true);
      if (errors.name || errors.value) return null;
      return {
        type: (subtype === "creditcard" || subtype === "loan"
          ? "liability"
          : "asset") as CreateAccount["type"],
        subtype: subtype as CreateAccount["subtype"],
        name: name.trim(),
        value: String(amount),
        currency,
      };
    },
  };
}

export function AccountFields({ form }: { form: ReturnType<typeof useNewAccount> }) {
  return (
    <div className="grid gap-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">What kind of account is it?</legend>
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
          {accountSubtypes.map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={form.subtype === type}
              onClick={() => form.setSubtype(type)}
              className={cn(
                "focus-visible:ring-ring flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border px-1 py-2.5 text-center text-xs sm:items-start sm:gap-2 sm:p-3 sm:text-left sm:text-sm transition-colors outline-none focus-visible:ring-2",
                form.subtype === type
                  ? "border-primary bg-primary/5 font-medium"
                  : "hover:bg-muted",
              )}
            >
              {createElement(accountSubtypeIcon(type), {
                className: cn(
                  "size-4.5",
                  form.subtype === type ? "text-primary" : "text-muted-foreground",
                ),
              })}
              {accountSubtypeLabels[type]}
            </button>
          ))}
        </div>
      </fieldset>
      {form.market === "property" ? (
        <HouseFields form={form.house} />
      ) : form.market === "crypto" || form.market === "stock" ? (
        <HoldingFields key={form.market} form={form.holding} only={form.market} />
      ) : (
        <TypedFields form={form} />
      )}
      {form.followable && (
        <button
          type="button"
          onClick={() => form.setByHand(!form.byHand)}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -mt-2 cursor-pointer justify-self-start rounded text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2"
        >
          {!form.byHand
            ? "Enter a value yourself instead"
            : form.subtype === "property"
              ? "Follow house prices instead"
              : "Find it on the market instead"}
        </button>
      )}
    </div>
  );
}

function TypedFields({ form }: { form: ReturnType<typeof useNewAccount> }) {
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor="account-name">Name</Label>
        <Input
          id="account-name"
          value={form.name}
          onChange={(event) => form.setName(event.target.value)}
          placeholder={NAME_EXAMPLE[form.subtype]}
          autoComplete="off"
          aria-invalid={!!form.errors.name}
        />
        {form.errors.name && <p className="text-destructive text-sm">{form.errors.name}</p>}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="account-value">{VALUE_LABEL[form.subtype] ?? "Value today"}</Label>
        <div className="flex gap-2">
          <Input
            id="account-value"
            value={form.value}
            onChange={(event) => form.setValue(event.target.value)}
            placeholder="0.00"
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={!!form.errors.value}
          />
          <CurrencySelect
            value={form.currency}
            onChange={form.setCurrency}
            className="w-28 shrink-0"
          />
        </div>
        {form.errors.value && <p className="text-destructive text-sm">{form.errors.value}</p>}
      </div>
    </>
  );
}
