import { syncConnectionDataCron } from "./sync-connection-data";
import { syncExchangeRates } from "./sync-exchange-rates";
import { syncInstitutions } from "./sync-institutions";
import { syncPrices } from "./sync-prices";

export async function handleScheduled(event: ScheduledEvent): Promise<void> {
  switch (event.cron) {
    case "0 * * * *":
      // Prices are converted with these rates, but don't depend on them arriving.
      await syncExchangeRates().catch((error) => console.error("Exchange rates failed", error));
      await syncPrices();
      break;
    case "0 0 * * *":
      await syncInstitutions();
      break;
    case "0 */6 * * *":
      await syncConnectionDataCron();
      break;
  }
}
