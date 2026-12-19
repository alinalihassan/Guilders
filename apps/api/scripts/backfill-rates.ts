import { addUtcDays, todayUtcDate } from "../src/lib/calendar-dates";
import { createDb } from "../src/lib/db";
import { type DayRate, getEcbRates, getWorldRates } from "../src/lib/frankfurter";
import { saveRates } from "../src/lib/rates";

const DEFAULT_START_DATE = "2000-01-01";

/** Periods of at most `days`, the latest first. */
function* periods(start: string, end: string, days: number) {
  for (let to = end; to >= start;) {
    const earliest = addUtcDays(to, -days);
    const from = earliest > start ? earliest : start;
    yield { from, to };
    to = addUtcDays(from, -1);
  }
}

/** Daily rates for what the ECB publishes today, weekly ones for every other currency. */
export async function backfillRates(startDate = DEFAULT_START_DATE) {
  const db = createDb();
  const today = todayUtcDate();
  const ecb = await getEcbRates();
  const fromEcb = new Set(ecb.map((item) => item.currency_code));
  const world = (await getWorldRates(today)).filter((item) => !fromEcb.has(item.currency_code));
  const others = new Set(world.map((item) => item.currency_code));
  const currencies = (await db.query.currency.findMany())
    .map((item) => item.code)
    .filter((code) => others.has(code));

  let total = 0;
  const save = async (label: string, rates: DayRate[]) => {
    const saved = await saveRates(db, rates);
    total += saved;
    console.log(`  ${label}: ${saved} rates`);
  };

  console.log(`Backfilling rates from ${today} down to ${startDate}...`);
  // Few and large requests: older years are limited to ten a minute.
  for (const { from, to } of periods(startDate, today, 5 * 365)) {
    await save(
      `Every currency, ${from} .. ${to}`,
      await getWorldRates(today, { from, to, currencies }),
    );
  }
  // After the others, so the ECB has the last word where both know a day.
  for (const { from, to } of periods(startDate, today, 365)) {
    await save(`ECB, ${from} .. ${to}`, await getEcbRates(from, to));
  }
  await save("Today", [...world, ...ecb]);
  console.log(`Done. ${total} rates saved.`);
}

if (import.meta.main) {
  backfillRates(process.argv[2]).catch((err) => {
    console.error("Backfill failed:", err);
    process.exit(1);
  });
}
