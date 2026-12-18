import type { Database } from "../../lib/db";
import { openSecret } from "../../lib/secrets";
import { getProviderCallbackBaseUrl } from "../callback-url";
import { EnableBankingClient } from "./client";

/** The app someone registered at Enable Banking themselves. Free for linking your own accounts. */
export type EnableBankingApp = { applicationId: string; privateKey: string };

export const NO_APP = "Add your Enable Banking key in Settings → Connections first.";

export function packApp(app: EnableBankingApp): string {
  return JSON.stringify(app);
}

export async function clientFromSecret(secret: string): Promise<EnableBankingClient> {
  const app = JSON.parse(await openSecret(secret)) as EnableBankingApp;
  return new EnableBankingClient(app.applicationId, app.privateKey);
}

/** Null when this user hasn't added a key. */
export async function clientForUser(
  db: Database,
  userId: string,
): Promise<EnableBankingClient | null> {
  const record = await db.query.provider.findFirst({ where: { name: "EnableBanking" } });
  if (!record) return null;
  const connection = await db.query.providerConnection.findFirst({
    where: { user_id: userId, provider_id: record.id },
  });
  return connection?.secret ? clientFromSecret(connection.secret) : null;
}

/** Where banks send people back to. Has to be listed on the app at Enable Banking. */
export function enableBankingRedirectUrl(): string | null {
  const base = getProviderCallbackBaseUrl();
  return base ? `${base}/callback/providers/enablebanking` : null;
}
