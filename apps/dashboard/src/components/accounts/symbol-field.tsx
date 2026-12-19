import type { MarketSymbol, Quote } from "@guilders/api/types";
import { Search, X } from "lucide-react";
import { useState } from "react";

import { Money } from "@/components/common/money";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPercent, formatUnits, shortAddress } from "@/lib/money";
import {
  isWalletAddress,
  useSymbolSearch,
  useWallet,
  type WalletSymbol,
} from "@/lib/queries/useMarket";
import { cn } from "@/lib/utils";

import { AccountIcon } from "./account-icon";

const TYPE_LABEL = { stock: "Stock", fund: "Fund", crypto: "Crypto", property: "Home" };

/** Search for something with a market price, then shows what was picked and what it costs today. */
export function SymbolField({
  value,
  onChange,
  wallet,
  onWallet,
  quote,
  isLoadingQuote,
  only,
  autoFocus,
}: {
  value: MarketSymbol | null;
  onChange: (symbol: MarketSymbol | null) => void;
  /** The address behind the value, when it was found by one. */
  wallet?: string | null;
  onWallet: (wallet: WalletSymbol, address: string) => void;
  quote: Quote | undefined;
  isLoadingQuote: boolean;
  /** Leave out to find anything. */
  only?: "stock" | "crypto";
  autoFocus?: boolean;
}) {
  const [search, setSearch] = useState("");
  const { data: found, isFetching, isError } = useSymbolSearch(search);
  const isAddress = only !== "stock" && isWalletAddress(search);
  const lookup = useWallet(isAddress ? search : "");

  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-xl border p-3">
        <SymbolLogo symbol={value} className="size-10" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{value.name}</p>
          <p className="text-muted-foreground truncate text-xs">
            {wallet
              ? shortAddress(wallet)
              : [value.symbol, value.exchange ?? TYPE_LABEL[value.type]].join(" · ")}
          </p>
        </div>
        <div className="text-right text-sm">
          {quote ? (
            <>
              <Money value={quote.price} currency={quote.currency} className="font-medium" />
              <Change value={quote.change} className="block text-xs" />
            </>
          ) : isLoadingQuote ? (
            <Skeleton className="h-8 w-20" />
          ) : (
            <span className="text-muted-foreground text-xs">No price found</span>
          )}
        </div>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-8"
          aria-label="Choose something else"
          onClick={() => onChange(null)}
        >
          <X />
        </Button>
      </div>
    );
  }

  const results = isAddress
    ? []
    : (found ?? []).filter((item) => !only || (only === "crypto") === (item.type === "crypto"));
  return (
    <Command
      shouldFilter={false}
      className="focus-within:border-ring focus-within:ring-ring/30 h-auto rounded-xl border bg-transparent focus-within:ring-2"
    >
      <CommandInput
        autoFocus={autoFocus}
        value={search}
        onValueChange={setSearch}
        placeholder={
          only === "crypto" ? "Bitcoin, ETH or a wallet address" : "Apple, VWCE or an ISIN"
        }
        aria-label={only === "crypto" ? "Find a coin" : "Find a stock or fund"}
      />
      <CommandList className="h-56 max-h-none p-1.5">
        {isAddress &&
          (lookup.data ? (
            <CommandItem
              value={search.trim()}
              onSelect={() => {
                onWallet(lookup.data, search.trim());
                setSearch("");
              }}
              className="gap-3 py-2"
            >
              <SymbolLogo symbol={lookup.data} className="size-8" />
              <span className="min-w-0 flex-1 truncate">{lookup.data.name}</span>
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {formatUnits(lookup.data.units)} {lookup.data.symbol}
              </span>
            </CommandItem>
          ) : (
            <CommandEmpty className="text-muted-foreground px-6 py-16 text-center text-sm">
              {lookup.isError ? lookup.error.message : "Looking into the wallet…"}
            </CommandEmpty>
          ))}
        {search.trim() && !isAddress && !results.length && (
          <CommandEmpty className="text-muted-foreground px-6 py-16 text-center text-sm">
            {isFetching
              ? "Searching…"
              : isError
                ? "Prices can't be reached right now. You can enter a value yourself."
                : `Nothing called “${search.trim()}”.`}
          </CommandEmpty>
        )}
        {!search.trim() && (
          <p className="text-muted-foreground flex h-52 flex-col items-center justify-center gap-2 px-6 text-center text-sm">
            <Search className="size-5 opacity-60" />
            {only === "crypto"
              ? "Pick a coin, or paste the public address of a wallet to follow what's in it."
              : "Search by name, ticker or ISIN. The value follows the market."}
          </p>
        )}
        {search.trim() &&
          results.map((item) => (
            <CommandItem
              key={item.symbol}
              value={item.symbol}
              onSelect={() => {
                onChange(item);
                setSearch("");
              }}
              className="gap-3 py-2"
            >
              <SymbolLogo symbol={item} className="size-8" />
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              <span className="text-muted-foreground shrink-0 text-xs">
                {[item.symbol, item.exchange].filter(Boolean).join(" · ")}
              </span>
            </CommandItem>
          ))}
      </CommandList>
    </Command>
  );
}

function SymbolLogo({ symbol, className }: { symbol: MarketSymbol; className?: string }) {
  return (
    <AccountIcon
      account={{
        name: symbol.name,
        image: symbol.logo_url,
        subtype: symbol.type === "crypto" ? "crypto" : "stock",
      }}
      className={className}
    />
  );
}

/** How much a price moved, such as +2.9%. */
export function Change({ value, className }: { value: number | null; className?: string }) {
  if (value == null) return null;
  const flat = Math.abs(value) < 0.0005;
  return (
    <span
      className={cn(
        "tabular-nums",
        flat ? "text-muted-foreground" : value > 0 ? "text-positive" : "text-destructive",
        className,
      )}
    >
      {flat ? "" : value > 0 ? "+" : "−"}
      {formatPercent(value)}
    </span>
  );
}
