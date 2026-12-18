import { recordBalances } from "../lib/balances";
import { createDb } from "../lib/db";
import { refreshHoldingPrices, refreshWallets } from "../lib/holdings";

export async function syncPrices() {
  const db = createDb();
  try {
    // First what is in them, then what that is worth.
    await refreshWallets(db);
    const updated = await refreshHoldingPrices(db);
    console.log(`Updated the value of ${updated} holdings`);
  } catch (error) {
    console.error("Prices failed", error);
  }
  // Also without new prices: a day that isn't written down can't be added later.
  await recordBalances(db);
}
