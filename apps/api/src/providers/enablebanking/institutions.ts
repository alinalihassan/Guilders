import { inArray, sql } from "drizzle-orm";

import { institution } from "../../db/schema/institutions";
import type { Database } from "../../lib/db";
import type { EnableBankingClient } from "./client";
import type { ASPSP } from "./types";

const CHUNK = 500;

type BankId = { name: string; country: string; maxConsent: number };

/** Banks have no id of their own, so what is needed to ask for access is the id. */
function encodeBankId(bank: ASPSP): string {
  const id: BankId = {
    name: bank.name,
    country: bank.country,
    maxConsent: bank.maximum_consent_validity,
  };
  return JSON.stringify(id);
}

export function decodeBankId(id: string): BankId | null {
  try {
    const parsed = JSON.parse(id.startsWith("{") ? id : decodeURIComponent(id)) as BankId;
    return parsed.name && parsed.country && Number(parsed.maxConsent) > 0 ? parsed : null;
  } catch {
    return null;
  }
}

/** The list is the same for everyone, so anyone's key can keep it up to date. */
export async function saveBanks(
  db: Database,
  providerId: number,
  client: EnableBankingClient,
): Promise<number> {
  const banks = (await client.getASPSPs()).filter((bank) => bank.psu_types.includes("personal"));
  const countries = new Set((await db.query.country.findMany()).map((item) => item.code));
  const rows = banks
    .filter((bank) => countries.has(bank.country))
    .map((bank) => ({
      provider_id: providerId,
      name: bank.name.slice(0, 100),
      logo_url: bank.logo,
      provider_institution_id: encodeBankId(bank),
      enabled: !bank.beta,
      country: bank.country,
    }))
    .filter((row) => row.provider_institution_id.length <= 255 && row.logo_url.length <= 255);
  for (let i = 0; i < rows.length; i += CHUNK) {
    await db
      .insert(institution)
      .values(rows.slice(i, i + CHUNK))
      .onConflictDoUpdate({
        target: [institution.provider_id, institution.provider_institution_id],
        set: {
          name: sql`excluded.name`,
          logo_url: sql`excluded.logo_url`,
          enabled: sql`excluded.enabled`,
          country: sql`excluded.country`,
        },
      });
  }

  // Banks that left, or changed how long access lasts and so came back under another id.
  const current = new Set(rows.map((row) => row.provider_institution_id));
  const saved = await db.query.institution.findMany({
    where: { provider_id: providerId, enabled: true },
    columns: { id: true, provider_institution_id: true },
  });
  const gone = saved.filter((item) => !current.has(item.provider_institution_id));
  for (let i = 0; i < gone.length; i += CHUNK) {
    const ids = gone.slice(i, i + CHUNK).map((item) => item.id);
    await db.update(institution).set({ enabled: false }).where(inArray(institution.id, ids));
  }
  return rows.length;
}
