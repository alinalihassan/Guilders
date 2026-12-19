import {
  Bitcoin,
  CarFront,
  ChartCandlestick,
  ChartLine,
  CreditCard,
  HandCoins,
  House,
  Landmark,
  type LucideIcon,
} from "lucide-react";
import { createElement, useState } from "react";

import type { AccountSubtype } from "@/lib/account-types";
import { cn } from "@/lib/utils";

const ICONS: Record<AccountSubtype, LucideIcon> = {
  depository: Landmark,
  brokerage: ChartCandlestick,
  crypto: Bitcoin,
  property: House,
  vehicle: CarFront,
  creditcard: CreditCard,
  loan: HandCoins,
  stock: ChartLine,
};

export function accountSubtypeIcon(subtype: string | null | undefined): LucideIcon {
  return ICONS[subtype as AccountSubtype] ?? Landmark;
}

export function AccountIcon({
  account,
  className,
}: {
  account: { name: string; image: string | null; subtype: string };
  className?: string;
}) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  if (account.image && failedImage !== account.image) {
    return (
      <img
        src={account.image}
        alt=""
        loading="lazy"
        onError={() => setFailedImage(account.image!)}
        className={cn(
          // Many logos are drawn in black.
          "bg-muted size-8 shrink-0 rounded-full object-cover dark:bg-white",
          className,
        )}
      />
    );
  }
  return (
    <span
      className={cn(
        "bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full",
        className,
      )}
    >
      {createElement(accountSubtypeIcon(account.subtype), { className: "size-[50%]" })}
    </span>
  );
}
