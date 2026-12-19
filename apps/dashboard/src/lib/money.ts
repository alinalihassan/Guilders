export type MoneyFormat = {
  /** "auto" drops the cents on round and large numbers. */
  cents?: boolean | "auto";
  /** Always show a plus for money coming in. */
  sign?: boolean;
  /** 12,400 becomes 12K. For chart axes. */
  compact?: boolean;
};

const formatters = new Map<string, Intl.NumberFormat>();

export function moneyFormatter(
  currency: string,
  { cents = true, sign, compact }: MoneyFormat = {},
) {
  const key = `${currency}|${cents}|${sign}|${compact}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "EUR",
      currencyDisplay: "narrowSymbol",
      signDisplay: sign ? "exceptZero" : "auto",
      ...(compact
        ? { notation: "compact", maximumFractionDigits: 1 }
        : cents === false
          ? { maximumFractionDigits: 0 }
          : {}),
    });
    formatters.set(key, formatter);
  }
  return formatter;
}

export function formatMoney(amount: number, currency: string, format: MoneyFormat = {}): string {
  const cents = format.cents === "auto" ? Math.abs(amount) < 100 : format.cents;
  // Avoid "-€0.00" and "-€0".
  const smallest = cents === false ? 0.5 : 0.005;
  const value = Math.abs(amount) < smallest ? 0 : amount;
  return moneyFormatter(currency, { ...format, cents }).format(value);
}

/** How many decimals amounts in a currency are kept in: three for dinars, two for nearly all. */
export function currencyDigits(currency: string | null | undefined): number {
  if (!currency) return 2;
  return Math.max(2, moneyFormatter(currency).resolvedOptions().maximumFractionDigits ?? 2);
}

/** The same shape as a real amount, with nothing to read. */
export function maskedMoney(currency: string): string {
  const symbol =
    moneyFormatter(currency)
      .formatToParts(0)
      .find((part) => part.type === "currency")?.value ?? "";
  return `${symbol}••••`;
}

/** How many shares or coins: "3" or "0.01250000" without the zeros. */
export function formatUnits(units: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(units);
}

/** Enough of a wallet address to recognise it by. */
export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function formatPercent(ratio: number): string {
  if (!Number.isFinite(ratio)) return "";
  const percent = Math.abs(ratio) * 100;
  return `${percent < 10 && percent > 0 ? percent.toFixed(1) : Math.round(percent)}%`;
}
