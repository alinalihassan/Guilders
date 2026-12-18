import type { CreateAccount } from "@guilders/api/types";
import { createElement, useState } from "react";

import { CurrencySelect } from "@/components/common/currency-select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type AccountSubtype, accountSubtypeLabels, accountSubtypes } from "@/lib/account-types";
import { parseAmount } from "@/lib/csv";
import { cn } from "@/lib/utils";

import { accountSubtypeIcon } from "./account-icon";

const VALUE_LABEL: Partial<Record<AccountSubtype, string>> = {
  depository: "Balance today",
  creditcard: "What you owe today",
  loan: "What you still owe",
};

/** State and fields for a new account. Shared by the dialog and the first-run setup. */
export function useNewAccount(defaultCurrency: string) {
  const [subtype, setSubtype] = useState<AccountSubtype>("depository");
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [chosenCurrency, setCurrency] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const currency = chosenCurrency ?? defaultCurrency;
  const amount = value.trim() === "" ? 0 : parseAmount(value);
  const errors = {
    name: name.trim() ? null : "Give the account a name.",
    value: amount == null ? "Enter a number, such as 1250.50." : null,
  };

  return {
    subtype,
    setSubtype,
    name,
    setName,
    value,
    setValue,
    currency,
    setCurrency,
    errors: showErrors ? errors : { name: null, value: null },
    /** The account to create, or null when something still needs fixing. */
    submit: (): CreateAccount | null => {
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
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {accountSubtypes.map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={form.subtype === type}
              onClick={() => form.setSubtype(type)}
              className={cn(
                "focus-visible:ring-ring flex cursor-pointer flex-col items-start gap-2 rounded-lg border p-3 text-left text-sm transition-colors outline-none focus-visible:ring-2",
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
      <div className="grid gap-2">
        <Label htmlFor="account-name">Name</Label>
        <Input
          id="account-name"
          value={form.name}
          onChange={(event) => form.setName(event.target.value)}
          placeholder="Everyday account"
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
    </div>
  );
}
