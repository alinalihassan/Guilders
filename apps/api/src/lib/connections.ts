import { eq } from "drizzle-orm";

import { institutionConnection } from "../db/schema/institution-connections";
import { providerConnection } from "../db/schema/provider-connections";
import type { Database } from "./db";
import { sealSecret } from "./secrets";

/** Saves the key someone brought, replacing the one they had. */
export async function saveProviderConnection(
  db: Database,
  { userId, providerId, secret }: { userId: string; providerId: number; secret: string },
): Promise<number> {
  const sealed = await sealSecret(secret);
  const [saved] = await db
    .insert(providerConnection)
    .values({ user_id: userId, provider_id: providerId, secret: sealed })
    .onConflictDoUpdate({
      target: [providerConnection.provider_id, providerConnection.user_id],
      set: { secret: sealed, updated_at: new Date() },
    })
    .returning({ id: providerConnection.id });
  if (!saved) throw new Error("Couldn't save the connection");
  return saved.id;
}

/** Links an institution to that key, or brings the link back to life when there was one. */
export async function saveInstitutionConnection(
  db: Database,
  fields: { institutionId: number; providerConnectionId: number; connectionId: string },
): Promise<number> {
  const existing = await db.query.institutionConnection.findFirst({
    where: {
      institution_id: fields.institutionId,
      provider_connection_id: fields.providerConnectionId,
    },
  });
  if (existing) {
    await db
      .update(institutionConnection)
      .set({ connection_id: fields.connectionId, broken: false })
      .where(eq(institutionConnection.id, existing.id));
    return existing.id;
  }
  const [created] = await db
    .insert(institutionConnection)
    .values({
      institution_id: fields.institutionId,
      provider_connection_id: fields.providerConnectionId,
      connection_id: fields.connectionId,
    })
    .returning({ id: institutionConnection.id });
  if (!created) throw new Error("Couldn't save the connection");
  return created.id;
}
