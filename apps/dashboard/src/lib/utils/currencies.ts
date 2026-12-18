import type { Currency } from "@guilders/api/types";

const FIRST = ["EUR", "GBP", "USD"];

/** The common ones first, then everything else by code. */
export function sortCurrencies(currencies: Currency[] | undefined): Currency[] {
  const rank = (code: string) => (FIRST.includes(code) ? FIRST.indexOf(code) : FIRST.length);
  return (currencies ?? []).toSorted(
    (a, b) => rank(a.code) - rank(b.code) || a.code.localeCompare(b.code),
  );
}
