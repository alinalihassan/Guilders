import { createDb } from "../lib/db";
import { refreshHoldingPrices, refreshWallets } from "../lib/holdings";

export async function syncPrices() {
  const db = createDb();
  // First what is in them, then what that is worth.
  await refreshWallets(db);
  const updated = await refreshHoldingPrices(db);
  console.log(`Updated the value of ${updated} holdings`);
}
