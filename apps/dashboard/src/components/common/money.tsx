import { formatMoney, maskedMoney, type MoneyFormat, moneyFormatter } from "@/lib/money";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type MoneyProps = {
  value: number | string;
  currency: string;
  /** Show a plus and colour money coming in. */
  signed?: boolean;
  cents?: MoneyFormat["cents"];
  /** For headlines: the cents are set smaller than the rest. */
  smallCents?: boolean;
  className?: string;
};

/** An amount of money. Every amount on screen goes through here, so "hide amounts" hides them all. */
export function Money({
  value,
  currency,
  signed = false,
  cents = true,
  smallCents = false,
  className,
}: MoneyProps) {
  const hidden = useStore((state) => state.amountsHidden);
  const amount = Number(value) || 0;
  const classes = cn(
    "whitespace-nowrap tabular-nums",
    signed && amount > 0 && "text-positive",
    className,
  );

  if (hidden) {
    return (
      <span className={classes}>
        <span aria-hidden>{maskedMoney(currency)}</span>
        <span className="sr-only">Amount hidden</span>
      </span>
    );
  }
  if (smallCents) {
    const parts = moneyFormatter(currency).formatToParts(Math.abs(amount) < 0.005 ? 0 : amount);
    const split = parts.findIndex((part) => part.type === "decimal");
    const join = (items: typeof parts) => items.map((part) => part.value).join("");
    return (
      <span className={classes}>
        {join(split < 0 ? parts : parts.slice(0, split))}
        {split >= 0 && <span className="text-[0.6em]">{join(parts.slice(split))}</span>}
      </span>
    );
  }
  return <span className={classes}>{formatMoney(amount, currency, { cents, sign: signed })}</span>;
}

/** For places that need a string, such as chart axes and labels. */
export function useMoneyText() {
  const hidden = useStore((state) => state.amountsHidden);
  return (amount: number, currency: string, format?: MoneyFormat) =>
    hidden ? maskedMoney(currency) : formatMoney(amount, currency, format);
}
