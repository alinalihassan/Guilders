import type { ListedTransaction } from "@guilders/api/types";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  type LucideIcon,
  Percent,
  ReceiptText,
} from "lucide-react";
import { createElement } from "react";

import { MerchantLogo } from "@/components/common/merchant-logo";
import { cn } from "@/lib/utils";

type Item = Pick<ListedTransaction, "amount" | "kind" | "image" | "description"> & {
  title: string;
  logoUrl?: string | null;
};

const INTEREST = /^(interest|rente|creditrente)\b/i;
const COSTS = /^(broker|bank|account|service|custody)\s+(fees?|costs?)\b/i;

/** For money that moves without a shop or a company in it. */
function iconFor({ kind, amount, description }: Item): LucideIcon | null {
  if (/^deposit\b/i.test(description)) return ArrowDownToLine;
  if (/^withdrawal\b/i.test(description)) return ArrowUpFromLine;
  if (INTEREST.test(description)) return Percent;
  if (COSTS.test(description) && Number(amount) < 0) return ReceiptText;
  return kind === "transfer" ? ArrowLeftRight : null;
}

/** The share it is about, the shop, or a sign for what happened. */
export function TransactionLogo({ item, className }: { item: Item; className?: string }) {
  const logoUrl = item.image ?? item.logoUrl;
  const icon = iconFor(item);
  return (
    <MerchantLogo
      key={logoUrl}
      name={item.title}
      logoUrl={logoUrl}
      className={className}
      fallback={
        icon && (
          <span
            aria-hidden
            className={cn(
              "bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-full",
              className,
            )}
          >
            {createElement(icon, { className: "size-[45%]" })}
          </span>
        )
      }
    />
  );
}
