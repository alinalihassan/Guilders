/** Free exchange rates from central banks, without a key: https://frankfurter.dev */
const BASE_URL = "https://api.frankfurter.dev";

export type DayRate = { date: string; currency_code: string; rate: number };

async function get<T>(path: string, params: Record<string, string>): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}?${new URLSearchParams(params)}`);
  if (!response.ok) {
    throw new Error(`Frankfurter failed: ${response.status} ${await response.text()}`);
  }
  return response.json() as Promise<T>;
}

/** What the European Central Bank publishes: about 30 currencies, every working day. */
export async function getEcbRates(from?: string, to?: string): Promise<DayRate[]> {
  if (!from) {
    const { date, rates } = await get<{ date: string; rates: Record<string, number> }>(
      "/v1/latest",
      { base: "EUR" },
    );
    return Object.entries(rates).map(([currency_code, rate]) => ({ date, currency_code, rate }));
  }
  const { rates } = await get<{ rates: Record<string, Record<string, number>> }>(
    `/v1/${from}..${to ?? ""}`,
    { base: "EUR" },
  );
  return Object.entries(rates).flatMap(([date, day]) =>
    Object.entries(day).map(([currency_code, rate]) => ({ date, currency_code, rate })),
  );
}

/** Nearly every currency, from many central banks together. With a period, one rate a week. */
export async function getWorldRates(
  today: string,
  period?: { from: string; to: string; currencies: string[] },
): Promise<DayRate[]> {
  const rows = await get<{ date: string; quote: string; rate: number }[]>("/v2/rates", {
    base: "EUR",
    ...(period && {
      from: period.from,
      to: period.to,
      quotes: period.currencies.join(","),
      group: "week",
    }),
  });
  return rows.map((row) => ({
    // Some banks publish Monday's rate on Friday.
    date: row.date > today ? today : row.date,
    currency_code: row.quote,
    rate: row.rate,
  }));
}
