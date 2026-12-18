import { createDb } from "../lib/db";
import { isProviderPaused } from "../lib/features";
import { syncConnectionData } from "../lib/sync-connection-data";
import type { ProviderName } from "../providers/types";

const PULL_BASED_PROVIDERS: ProviderName[] = ["EnableBanking", "Teller", "LunchFlow", "Trading212"];

export async function syncConnectionDataCron() {
  const db = createDb();

  const providers = await db.query.provider.findMany({
    where: { name: { in: PULL_BASED_PROVIDERS.filter((name) => !isProviderPaused(name)) } },
  });

  if (!providers.length) {
    console.log("[sync-connection-data cron] no pull-based providers found");
    return;
  }

  const providerIds = providers.map((p) => p.id);

  const providerConnections = await db.query.providerConnection.findMany({
    where: { provider_id: { in: providerIds } },
    with: {
      provider: true,
      institutionConnections: true,
    },
  });

  let synced = 0;
  let failed = 0;

  for (const provConn of providerConnections) {
    const providerName = provConn.provider?.name as ProviderName | undefined;
    // Banks connected before people brought their own key wait until they add one.
    if (!providerName || !provConn.secret) continue;

    for (const instConn of provConn.institutionConnections) {
      if (instConn.broken) continue;

      try {
        await syncConnectionData({
          providerName,
          userId: provConn.user_id,
          institutionConnectionId: instConn.id,
        });
        synced++;
      } catch (error) {
        failed++;
        console.error(
          `[sync-connection-data cron] Failed to sync ${providerName} connection ${instConn.id}:`,
          error,
        );
      }
    }
  }

  console.log("[sync-connection-data cron] complete", { synced, failed });
}
