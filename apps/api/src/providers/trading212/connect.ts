import { institution } from "../../db/schema/institutions";
import { saveInstitutionConnection, saveProviderConnection } from "../../lib/connections";
import { createDb } from "../../lib/db";
import { queueSyncs, trackSync } from "../../lib/sync-jobs";
import { QUICK_LOOK, Trading212Error } from "./client";
import { fetchPortfolio, saveTrading212 } from "./sync";

const connectionKey = (userId: string) => `trading212:${userId}`;

/** Checks the key by using it, so nothing is saved for one that doesn't work. */
export async function connectTrading212(params: {
  userId: string;
  providerId: number;
  apiKey: string;
  apiSecret: string;
  logoUrl: string;
}) {
  const credentials = `${params.apiKey}:${params.apiSecret}`;
  const portfolio = await fetchPortfolio(credentials);

  const db = createDb();
  const current = await db.query.account.findFirst({
    where: {
      user_id: params.userId,
      parent: { isNull: true },
      institutionConnection: { connection_id: connectionKey(params.userId) },
    },
  });
  if (current && current.provider_account_id !== String(portfolio.summary.id)) {
    throw new Trading212Error(
      409,
      "This key belongs to another Trading 212 account. Disconnect the current one first.",
    );
  }

  const providerConnectionId = await saveProviderConnection(db, {
    userId: params.userId,
    providerId: params.providerId,
    secret: credentials,
  });
  const [record] = await db
    .insert(institution)
    .values({
      name: "Trading 212",
      logo_url: params.logoUrl,
      provider_id: params.providerId,
      provider_institution_id: "trading212",
      enabled: true,
      country: null,
    })
    .onConflictDoUpdate({
      target: [institution.provider_id, institution.provider_institution_id],
      set: { logo_url: params.logoUrl },
    })
    .returning({ id: institution.id });
  const connectionId = await saveInstitutionConnection(db, {
    institutionId: record!.id,
    providerConnectionId,
    connectionId: connectionKey(params.userId),
  });

  await trackSync(db, connectionId, () =>
    saveTrading212(
      db,
      params.userId,
      connectionId,
      credentials,
      params.logoUrl,
      portfolio,
      QUICK_LOOK,
    ),
  );
  const saved = await db.query.institutionConnection.findFirst({ where: { id: connectionId } });
  if (saved?.sync_status === "done" && !saved.history_complete) {
    // The older part can take minutes, so nobody has to wait for it.
    await queueSyncs(db, [
      { providerName: "Trading212", userId: params.userId, institutionConnectionId: connectionId },
    ]);
  }
  return { accounts: 1, institutions: 1 };
}
