import { createDb } from "../lib/db";
import { isProviderPaused } from "../lib/features";
import { queueSyncs } from "../lib/sync-jobs";
import type { ProviderName } from "../providers/types";

const PULL_BASED_PROVIDERS: ProviderName[] = ["EnableBanking", "Teller", "LunchFlow", "Trading212"];

/** Puts an update in line for every connection that doesn't tell us about new data itself. */
export async function syncConnectionDataCron() {
  const db = createDb();
  const connections = await db.query.providerConnection.findMany({
    where: {
      // Banks connected before people brought their own key wait until they add one.
      secret: { isNotNull: true },
      provider: { name: { in: PULL_BASED_PROVIDERS.filter((name) => !isProviderPaused(name)) } },
    },
    with: {
      provider: true,
      institutionConnections: { where: { broken: false } },
    },
  });
  const jobs = connections.flatMap((connection) =>
    connection.institutionConnections.map((item) => ({
      providerName: connection.provider!.name as ProviderName,
      userId: connection.user_id,
      institutionConnectionId: item.id,
    })),
  );
  await queueSyncs(db, jobs);
  console.log("[sync-connection-data cron] queued", { connections: jobs.length });
}
