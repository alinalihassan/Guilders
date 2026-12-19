import type { Merchant } from "@guilders/api/types";
import { useState } from "react";

import { MerchantLogo } from "@/components/common/merchant-logo";
import { Input } from "@/components/ui/input";
import { matchMerchants } from "@/lib/match-merchants";
import { useMerchants } from "@/lib/queries/useMerchants";
import { cn } from "@/lib/utils";

/** A name to type freely, with the merchants you already have as you type. */
export function PayeeInput({
  id,
  value,
  onChange,
  onPick,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onPick: (merchant: Merchant) => void;
}) {
  const { data: merchants = [] } = useMerchants();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const matches = open ? matchMerchants(merchants, value) : [];
  const isOpen = matches.length > 0;

  const pick = (merchant: Merchant) => {
    onPick(merchant);
    setOpen(false);
    setActive(-1);
  };

  return (
    <div className="relative">
      <Input
        id={id}
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={isOpen && active >= 0 ? `${id}-${active}` : undefined}
        data-keeps-escape={isOpen || undefined}
        autoComplete="off"
        maxLength={1000}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (!isOpen) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            // One step before the first is the text itself.
            const size = matches.length + 1;
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActive(((active + 1 + step + size) % size) - 1);
          } else if (event.key === "Enter" && active >= 0) {
            event.preventDefault();
            pick(matches[active]!);
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {isOpen && (
        <div
          id={`${id}-list`}
          role="listbox"
          aria-label="Merchants"
          className="bg-popover animate-in fade-in-0 absolute inset-x-0 top-full z-20 mt-1 rounded-lg border p-1 shadow-md duration-100"
        >
          {matches.map((merchant, index) => (
            <div
              key={merchant.id}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === active}
              className={cn(
                "flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm",
                index === active && "bg-muted",
              )}
              onPointerMove={() => setActive(index)}
              // Before the input loses focus, which would close the list first.
              onPointerDown={(event) => event.preventDefault()}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(merchant)}
            >
              <MerchantLogo
                name={merchant.name}
                logoUrl={merchant.logo_url}
                className="size-6 text-xs"
              />
              <span className="truncate">{merchant.name}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
