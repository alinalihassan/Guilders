import { eachUtcDateInclusive } from "./calendar-dates";

/**
 * What existing homes in the Netherlands sell for, per quarter, as an index where 2020 is 100.
 * Open data from Statistics Netherlands and the Land Registry (table 85792ENG). A home follows it
 * the way shares follow a price: value = units × index.
 */
const TABLE = "https://opendata.cbs.nl/ODataApi/odata/85792ENG";
const HEADERS = { "User-Agent": "Mozilla/5.0", Accept: "application/json" };
const TIMEOUT_MS = 8_000;
const TTL_MS = 24 * 60 * 60 * 1000;
const PREFIX = "CBS:";

const REGIONS: Record<string, string> = {
  NL01: "Netherlands",
  GM0363: "Amsterdam",
  GM0599: "Rotterdam",
  GM0518: "The Hague",
  GM0344: "Utrecht (city)",
  PV22: "Drenthe",
  PV24: "Flevoland",
  PV21: "Friesland",
  PV25: "Gelderland",
  PV20: "Groningen",
  PV31: "Limburg",
  PV30: "North Brabant",
  PV27: "North Holland",
  PV23: "Overijssel",
  PV28: "South Holland",
  PV26: "Utrecht",
  PV29: "Zeeland",
};

export const houseRegions = Object.entries(REGIONS).map(([code, name]) => ({
  symbol: PREFIX + code,
  name,
}));

export function isHouseSymbol(symbol: string): boolean {
  return symbol.toUpperCase().startsWith(PREFIX);
}

export type HouseQuarter = { year: number; quarter: number; index: number };

const cache = new Map<string, { expiresAt: number; quarters: HouseQuarter[] }>();

/** Oldest first. Null for a region that isn't there, or when the source can't be reached. */
export async function getHouseQuarters(symbol: string): Promise<HouseQuarter[] | null> {
  const region = symbol.toUpperCase().slice(PREFIX.length);
  if (!REGIONS[region]) return null;
  const cached = cache.get(region);
  if (cached && cached.expiresAt > Date.now()) return cached.quarters;

  const query = new URLSearchParams({
    $filter: `startswith(Regions,'${region}')`,
    $select: "Periods,PriceIndexPurchasePrices_1",
  });
  try {
    const response = await fetch(`${TABLE}/TypedDataSet?${query}`, {
      headers: HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(String(response.status));
    const data = (await response.json()) as {
      value: { Periods: string; PriceIndexPurchasePrices_1: number | null }[];
    };
    const quarters = data.value
      .flatMap((row) => {
        // "2026KW03" is a quarter; whole years end in "JJ00".
        const match = row.Periods.match(/^(\d{4})KW(\d{2})$/);
        const index = row.PriceIndexPurchasePrices_1;
        return match && index ? [{ year: Number(match[1]), quarter: Number(match[2]), index }] : [];
      })
      .toSorted((a, b) => a.year - b.year || a.quarter - b.quarter);
    if (!quarters.length) return null;
    cache.set(region, { expiresAt: Date.now() + TTL_MS, quarters });
    return quarters;
  } catch (error) {
    console.warn("[house-prices] request failed", error instanceof Error ? error.message : error);
    // Last quarter's numbers are better than none.
    return cached?.quarters ?? null;
  }
}

export function houseRegionName(symbol: string): string {
  return REGIONS[symbol.toUpperCase().slice(PREFIX.length)] ?? "Netherlands";
}

const dayNumber = (time: number) => time / 86_400_000;

/** The middle of the quarter, which is what its average describes best. */
function middleOf({ year, quarter }: HouseQuarter): number {
  return dayNumber(Date.UTC(year, quarter * 3 - 2, 15));
}

/** The index on a day, drawn as a line between quarters. Level before the first and after the last. */
export function houseIndexOn(quarters: HouseQuarter[], date: string): number {
  const day = dayNumber(Date.parse(`${date}T00:00:00Z`));
  const after = quarters.findIndex((quarter) => middleOf(quarter) >= day);
  if (after === -1) return quarters.at(-1)!.index;
  if (after === 0) return quarters[0]!.index;
  const left = quarters[after - 1]!;
  const right = quarters[after]!;
  const share = (day - middleOf(left)) / (middleOf(right) - middleOf(left));
  return left.index + (right.index - left.index) * share;
}

export async function getHousePriceSeries(symbol: string, from: string, to: string) {
  const quarters = await getHouseQuarters(symbol);
  if (!quarters) return null;
  const prices = new Map(
    [...eachUtcDateInclusive(from, to)].map((date) => [date, houseIndexOn(quarters, date)]),
  );
  return { currency: "EUR", prices };
}
