import { eq } from "drizzle-orm";

import { institutionConnection } from "../../db/schema/institution-connections";
import { saveProviderConnection } from "../../lib/connections";
import { createDb } from "../../lib/db";
import { openSecret } from "../../lib/secrets";
import { EnableBankingClient, EnableBankingError } from "./client";
import { type EnableBankingApp, enableBankingRedirectUrl, packApp } from "./credentials";
import { saveBanks } from "./institutions";

/** Something about the key or the app that its owner can put right. */
export class EnableBankingSetupError extends Error {}

async function checkApp(client: EnableBankingClient): Promise<void> {
  let app;
  try {
    app = await client.getApplication();
  } catch (error) {
    if (error instanceof EnableBankingError) {
      if (error.status >= 500 || error.status === 429) throw error;
      throw new EnableBankingSetupError(
        "Enable Banking doesn't recognise this key. Check that the application ID and the file belong together.",
      );
    }
    throw new EnableBankingSetupError(
      "This isn't a private key. Use the .pem file your browser saved when you registered the app.",
    );
  }
  if (app.environment !== "PRODUCTION") {
    throw new EnableBankingSetupError(
      "This is a Sandbox app, which only has made-up banks. Register one with Production selected.",
    );
  }
  if (!app.active) {
    throw new EnableBankingSetupError(
      "Your app isn't active yet. Choose “Activate by linking accounts” at Enable Banking, then try again.",
    );
  }
  const redirectUrl = enableBankingRedirectUrl();
  if (redirectUrl && !app.redirect_urls.includes(redirectUrl)) {
    throw new EnableBankingSetupError(
      `Your app doesn't have the right redirect URL. Set it to ${redirectUrl} at Enable Banking.`,
    );
  }
}

/** Saves the key once it works, and fetches the list of banks it can reach. */
export async function connectEnableBanking(params: {
  userId: string;
  providerId: number;
  app: EnableBankingApp;
}) {
  const client = new EnableBankingClient(params.app.applicationId, params.app.privateKey);
  await checkApp(client);

  const db = createDb();
  await saveBanks(db, params.providerId, client);

  const previous = await db.query.providerConnection.findFirst({
    where: { user_id: params.userId, provider_id: params.providerId },
  });
  const id = await saveProviderConnection(db, {
    userId: params.userId,
    providerId: params.providerId,
    secret: packApp(params.app),
  });
  // Access a bank gave to one app doesn't work with another, so those have to be approved again.
  if (previous && (await applicationOf(previous.secret)) !== params.app.applicationId) {
    await db
      .update(institutionConnection)
      .set({ broken: true })
      .where(eq(institutionConnection.provider_connection_id, id));
  }
  return { accounts: 0, institutions: 0 };
}

async function applicationOf(secret: string | null): Promise<string | null> {
  if (!secret) return null;
  try {
    return (JSON.parse(await openSecret(secret)) as EnableBankingApp).applicationId;
  } catch {
    return null;
  }
}
