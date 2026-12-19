export type MoneyFormat = {
  /** "auto" drops the cents on round and large numbers. */
  cents?: boolean | "auto";
  /** Always show a plus for money coming in. */
  sign?: boolean;
  /** 12,400 becomes 12K. For chart axes. */
  compact?: boolean;
};

const formatters = new Map<string, Intl.NumberFormat>();

/**
 * Hermes knows currencies but not every option the web has (no parts, no compact notation, no
 * forced sign), so the plus and the K are added here.
 */
export function moneyFormatter(
  currency: string,
  { cents = true }: Pick<MoneyFormat, "cents"> = {},
) {
  const key = `${currency}|${cents}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    const options: Intl.NumberFormatOptions = {
      style: "currency",
      currency: currency || "EUR",
      ...(cents === false ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
    };
    try {
      formatter = new Intl.NumberFormat(undefined, { ...options, currencyDisplay: "narrowSymbol" });
    } catch {
      formatter = new Intl.NumberFormat(undefined, options);
    }
    formatters.set(key, formatter);
  }
  return formatter;
}

/** "€" or "$": what is left of a formatted zero without its digits. */
export function currencySymbol(currency: string): string {
  return moneyFormatter(currency, { cents: false })
    .format(0)
    .replace(/[\d\s.,-]/g, "");
}

function compactNumber(amount: number): string {
  const size = Math.abs(amount);
  const short = (value: number, unit: string) =>
    `${value >= 100 || Number.isInteger(value) ? Math.round(value) : value.toFixed(1)}${unit}`;
  if (size >= 1_000_000) return short(size / 1_000_000, "M");
  if (size >= 1_000) return short(size / 1_000, "K");
  return String(Math.round(size));
}

export function formatMoney(amount: number, currency: string, format: MoneyFormat = {}): string {
  const cents = format.cents === "auto" ? Math.abs(amount) < 100 : format.cents;
  // Avoid "-€0.00" and "-€0".
  const smallest = cents === false ? 0.5 : 0.005;
  const value = Math.abs(amount) < smallest ? 0 : amount;
  const plus = format.sign && value > 0 ? "+" : "";
  if (format.compact) {
    return `${value < 0 ? "-" : plus}${currencySymbol(currency)}${compactNumber(value)}`;
  }
  return plus + moneyFormatter(currency, { cents }).format(value);
}

/** The same shape as a real amount, with nothing to read. */
export function maskedMoney(currency: string): string {
  return `${currencySymbol(currency)}••••`;
}

/** How many shares or coins: "3" or "0.01250000" without the zeros. */
export function formatUnits(units: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(units);
}

export function formatPercent(ratio: number): string {
  if (!Number.isFinite(ratio)) return "";
  const percent = Math.abs(ratio) * 100;
  return `${percent < 10 && percent > 0 ? percent.toFixed(1) : Math.round(percent)}%`;
}

/** What someone typed as an amount, as the API wants it: "12,50" becomes "12.50". */
export function parseAmount(text: string): number | null {
  const cleaned = text.replace(/[^\d.,-]/g, "");
  if (!/\d/.test(cleaned)) return null;
  // The last comma or point is the decimal one; any before it group thousands.
  const last = Math.max(cleaned.lastIndexOf(","), cleaned.lastIndexOf("."));
  const decimals = last >= 0 ? cleaned.length - last - 1 : 0;
  const whole = last >= 0 && decimals <= 2 ? cleaned.slice(0, last) : cleaned;
  const fraction = last >= 0 && decimals <= 2 ? cleaned.slice(last + 1) : "";
  const value = Number(`${whole.replace(/[.,]/g, "")}.${fraction || "0"}`);
  return Number.isFinite(value) ? value : null;
}
