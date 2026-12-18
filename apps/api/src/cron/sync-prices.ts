import { createDb } from "../lib/db";
import { refreshHoldingPrices } from "../lib/holdings";

export async function syncPrices() {
  const updated = await refreshHoldingPrices(createDb());
  console.log(`Updated the value of ${updated} holdings`);
}
