import { createDb } from "../../lib/db";
import { signState } from "../state";
import type {
  ConnectionParams,
  ConnectResult,
  DeregisterUserOptions,
  DeregisterUserResult,
  IProvider,
  ProviderAccount,
  ProviderInstitution,
  ProviderName,
  ProviderTransaction,
  RefreshConnectionResult,
  RegisterUserResult,
} from "../types";
import { EnableBankingError } from "./client";
import { clientForUser, clientFromSecret, enableBankingRedirectUrl, NO_APP } from "./credentials";
import { decodeBankId } from "./institutions";

/**
 * European banks, through an app each person registers at Enable Banking for themselves. That is
 * free and needs no contract, but only opens accounts its owner has linked to it.
 */
export class EnableBankingProvider implements IProvider {
  readonly name: ProviderName = "EnableBanking";
  readonly enabled = true;

  /** Saved when someone adds their key (see `connect.ts`). */
  async getInstitutions(): Promise<ProviderInstitution[]> {
    return [];
  }

  async registerUser(_userId: string): Promise<RegisterUserResult> {
    return { success: false, error: NO_APP };
  }

  /** Gives the access back to the bank. Runs after the user is gone, hence the options. */
  async deregisterUser(
    userId: string,
    options?: DeregisterUserOptions,
  ): Promise<DeregisterUserResult> {
    const db = createDb();
    let client;
    try {
      client = options?.userSecret
        ? await clientFromSecret(options.userSecret)
        : await clientForUser(db, userId);
    } catch {
      // Without a readable key nothing can be given back. The access ends by itself.
    }
    if (!client) return { success: true };

    const sessions =
      options?.connectionIds ??
      (
        await db.query.institutionConnection.findMany({
          where: {
            providerConnection: { user_id: userId, provider: { name: this.name } },
          },
        })
      ).map((item) => item.connection_id);
    for (const session of sessions) {
      if (!session) continue;
      try {
        await client.deleteSession(session);
      } catch (error) {
        console.error("[EnableBanking] Failed to delete session", error);
      }
    }
    return { success: true };
  }

  async connect({ userId, institutionId }: ConnectionParams): Promise<ConnectResult> {
    const db = createDb();
    const client = await clientForUser(db, userId);
    if (!client) return { success: false, error: NO_APP };

    const record = await db.query.institution.findFirst({ where: { id: institutionId } });
    const bank = record && decodeBankId(record.provider_institution_id);
    if (!bank) return { success: false, error: "Bank not found" };

    const redirectUrl = enableBankingRedirectUrl();
    const secret = process.env.GUILDERS_SECRET;
    if (!redirectUrl || !secret) {
      return {
        success: false,
        error: "Bank connections need a public address and GUILDERS_SECRET on this server.",
      };
    }

    try {
      const authorization = await client.createAuthorization({
        validUntil: new Date(Date.now() + bank.maxConsent * 1000)
          .toISOString()
          .replace("Z", "+00:00"),
        aspspName: bank.name,
        aspspCountry: bank.country,
        redirectUrl,
        state: await signState({ userId, institutionId }, secret),
        userId,
      });
      return { success: true, data: { redirectURI: authorization.url, type: "redirect" } };
    } catch (error) {
      if (error instanceof EnableBankingError && error.code === "REDIRECT_URI_NOT_ALLOWED") {
        return {
          success: false,
          error: `Add ${redirectUrl} to the redirect URLs of your app at Enable Banking.`,
        };
      }
      return { success: false, error: error instanceof Error ? error.message : "Unknown error" };
    }
  }

  async reconnect(params: ConnectionParams): Promise<ConnectResult> {
    return this.connect(params);
  }

  async refreshConnection(connectionId: string): Promise<RefreshConnectionResult> {
    const found = await createDb().query.institutionConnection.findFirst({
      where: { connection_id: connectionId },
      with: { providerConnection: true },
    });
    if (!found?.providerConnection) return { success: false, error: "Connection not found" };
    return this.connect({
      userId: found.providerConnection.user_id,
      institutionId: found.institution_id,
    });
  }

  async getAccounts(): Promise<ProviderAccount[]> {
    throw new Error("Enable Banking is read per connection, see sync.ts");
  }

  async getTransactions(): Promise<ProviderTransaction[]> {
    throw new Error("Enable Banking is read per connection, see sync.ts");
  }
}
