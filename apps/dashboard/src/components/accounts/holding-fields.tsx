import type { CreateAccount, MarketSymbol } from "@guilders/api/types";
import { useState } from "react";

import { Money } from "@/components/common/money";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseAmount, parseQuantity } from "@/lib/csv";
import { currencyDigits, formatUnits } from "@/lib/money";
import { useQuote, type WalletSymbol } from "@/lib/queries/useMarket";

import { Change, SymbolField } from "./symbol-field";

const AMOUNT_DECIMALS = 8;

/** State and fields for units of a stock, fund or coin. */
export function useNewHolding(currency?: string) {
  const [symbol, setSymbol] = useState<MarketSymbol | null>(null);
  const [wallet, setWallet] = useState<{ address: string; units: number } | null>(null);
  const [units, setUnits] = useState("");
  const [paid, setPaid] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const { data: quote, isLoading: isLoadingQuote } = useQuote(symbol, currency);

  const amount = wallet ? wallet.units : parseQuantity(units);
  const cost = paid.trim() ? parseAmount(paid, { digits: currencyDigits(quote?.currency) }) : null;
  const errors = {
    symbol: !symbol
      ? "Choose what you own."
      : !quote && !isLoadingQuote
        ? "There's no price for this one. Choose another listing."
        : null,
    units:
      !wallet && (amount == null || amount <= 0) ? "Enter how many you own, such as 12.5." : null,
    paid: paid.trim() && (cost == null || cost < 0) ? "Enter a number, or leave it empty." : null,
  };

  return {
    symbol,
    setSymbol: (next: MarketSymbol | null) => {
      setWallet(null);
      setSymbol(next);
    },
    wallet,
    setWallet: (found: WalletSymbol, address: string) => {
      setWallet({ address, units: found.units });
      setSymbol(found);
    },
    units,
    setUnits,
    paid,
    setPaid,
    quote,
    isLoadingQuote,
    worth: quote && amount != null && (amount || wallet) ? amount * quote.price : null,
    cost,
    errors: showErrors ? errors : { symbol: null, units: null, paid: null },
    reset: () => {
      setSymbol(null);
      setWallet(null);
      setUnits("");
      setPaid("");
      setShowErrors(false);
    },
    submit: (parent?: number): CreateAccount | null => {
      setShowErrors(true);
      if (!symbol || !quote || amount == null || errors.units || errors.paid) return null;
      return {
        type: "asset" as CreateAccount["type"],
        subtype: (symbol.type === "crypto" ? "crypto" : "stock") as CreateAccount["subtype"],
        name: symbol.name.slice(0, 100),
        ticker: quote.symbol,
        units: String(Number(amount.toFixed(AMOUNT_DECIMALS))),
        cost: cost == null ? null : String(cost),
        value: (amount * quote.price).toFixed(4),
        currency: quote.currency,
        image: symbol.logo_url,
        parent,
        wallet_address: wallet?.address,
      };
    },
  };
}

export function HoldingFields({
  form,
  only,
  autoFocus,
}: {
  form: ReturnType<typeof useNewHolding>;
  only?: "stock" | "crypto";
  autoFocus?: boolean;
}) {
  const { quote, worth, cost, errors } = form;
  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <SymbolField
          value={form.symbol}
          onChange={form.setSymbol}
          wallet={form.wallet?.address}
          onWallet={form.setWallet}
          quote={quote}
          isLoadingQuote={form.isLoadingQuote}
          only={only}
          autoFocus={autoFocus}
        />
        {errors.symbol && <p className="text-destructive text-sm">{errors.symbol}</p>}
      </div>
      {form.symbol && (
        <div className="grid grid-cols-2 items-start gap-3">
          <div className="grid gap-2">
            <Label htmlFor="holding-units">{form.wallet ? "In the wallet" : "How many"}</Label>
            <Input
              id="holding-units"
              readOnly={!!form.wallet}
              // What comes next after choosing.
              autoFocus={!form.wallet}
              value={form.wallet ? formatUnits(form.wallet.units) : form.units}
              onChange={(event) => form.setUnits(event.target.value)}
              placeholder="0"
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={!!errors.units}
            />
            {errors.units && <p className="text-destructive text-sm">{errors.units}</p>}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="holding-paid">
              Paid in total
              <span className="text-muted-foreground font-normal">
                {quote ? `, in ${quote.currency}` : ""}
              </span>
            </Label>
            <Input
              id="holding-paid"
              autoFocus={!!form.wallet}
              value={form.paid}
              onChange={(event) => form.setPaid(event.target.value)}
              placeholder="Optional"
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={!!errors.paid}
            />
            {errors.paid && <p className="text-destructive text-sm">{errors.paid}</p>}
          </div>
          <p className="text-muted-foreground col-span-2 min-h-5 text-sm" aria-live="polite">
            {worth != null && quote && (
              <>
                Worth{" "}
                <Money
                  value={worth}
                  currency={quote.currency}
                  className="text-foreground font-medium"
                />{" "}
                today
                {cost ? (
                  <>
                    , <Change value={worth / cost - 1} /> since you bought it
                  </>
                ) : null}
              </>
            )}
            {form.wallet && (
              <span className="mt-1 block">
                Checked every hour. An address only shows what's in a wallet, it can't move
                anything.
              </span>
            )}
          </p>
        </div>
      )}
    </div>
  );
}
