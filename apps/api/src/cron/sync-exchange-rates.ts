import { todayUtcDate } from "../lib/calendar-dates";
import { createDb } from "../lib/db";
import { type DayRate, getEcbRates, getWorldRates } from "../lib/frankfurter";
import { saveRates } from "../lib/rates";

export async function syncExchangeRates() {
  const db = createDb();
  const [ecb, world] = await Promise.allSettled([getEcbRates(), getWorldRates(todayUtcDate())]);
  for (const result of [ecb, world]) {
    if (result.status === "rejected") console.error("Exchange rates failed", result.reason);
  }
  const main: DayRate[] = ecb.status === "fulfilled" ? ecb.value : [];
  // The history of these comes from the ECB, so the others only fill in what it doesn't have.
  const fromEcb = new Set(main.map((item) => item.currency_code));
  const others =
    ecb.status === "fulfilled" && world.status === "fulfilled"
      ? world.value.filter((item) => !fromEcb.has(item.currency_code))
      : [];
  const saved = await saveRates(db, [...main, ...others]);
  console.log(`Synced ${saved} exchange rates`);
}
