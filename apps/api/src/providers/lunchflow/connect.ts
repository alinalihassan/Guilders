import { institution } from "../../db/schema/institutions";
import { saveInstitutionConnection, saveProviderConnection } from "../../lib/connections";
import { createDb } from "../../lib/db";
import { syncConnectionData } from "../../lib/sync-connection-data";
import { LunchFlowApiError, listAccounts } from "./client";
import {
  isActiveLunchFlowAccount,
  lunchFlowInstitutionKey,
  pickLogoUrl,
  truncateName,
} from "./map";

export type ConnectLunchFlowResult = {
  accounts: number;
  institutions: number;
};

export async function connectLunchFlow(params: {
  userId: string;
  providerId: number;
  apiKey: string;
  fallbackLogoUrl: string;
}): Promise<ConnectLunchFlowResult> {
  const accounts = await listAccounts(params.apiKey);
  const activeAccounts = accounts.filter((account) => isActiveLunchFlowAccount(account.status));

  const db = createDb();
  const providerConnectionId = await saveProviderConnection(db, {
    userId: params.userId,
    providerId: params.providerId,
    secret: params.apiKey,
  });

  const grouped = new Map<string, (typeof activeAccounts)[number]>();
  for (const account of activeAccounts) {
    const key = lunchFlowInstitutionKey(account);
    if (!grouped.has(key)) grouped.set(key, account);
  }

  const institutionConnectionIds: number[] = [];

  for (const [providerInstitutionId, sample] of grouped) {
    const [institutionRecord] = await db
      .insert(institution)
      .values({
        name: truncateName(sample.institution_name, 100),
        logo_url: pickLogoUrl(sample.institution_logo, params.fallbackLogoUrl),
        provider_id: params.providerId,
        provider_institution_id: providerInstitutionId,
        enabled: true,
        country: null,
      })
      .onConflictDoUpdate({
        target: [institution.provider_id, institution.provider_institution_id],
        set: {
          name: truncateName(sample.institution_name, 100),
          logo_url: pickLogoUrl(sample.institution_logo, params.fallbackLogoUrl),
        },
      })
      .returning();

    if (!institutionRecord) continue;

    institutionConnectionIds.push(
      await saveInstitutionConnection(db, {
        institutionId: institutionRecord.id,
        providerConnectionId,
        connectionId: `lunchflow:${params.userId}:${providerInstitutionId}`,
      }),
    );
  }

  for (const institutionConnectionId of institutionConnectionIds) {
    try {
      await syncConnectionData({
        providerName: "LunchFlow",
        userId: params.userId,
        institutionConnectionId,
      });
    } catch (error) {
      console.error("[LunchFlow] Failed to sync institution connection", {
        institutionConnectionId,
        error,
      });
    }
  }

  return {
    accounts: activeAccounts.length,
    institutions: institutionConnectionIds.length,
  };
}

export function isInvalidLunchFlowKey(error: unknown): boolean {
  return error instanceof LunchFlowApiError && (error.status === 401 || error.status === 403);
}
