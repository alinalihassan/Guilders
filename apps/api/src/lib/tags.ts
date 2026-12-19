import { and, eq, inArray } from "drizzle-orm";

import { tag, transactionTag } from "../db/schema/tags";
import type { Queryable } from "./balances";
import type { Database } from "./db";

export async function validateTagIds(
  db: Database,
  userId: string,
  tagIds: number[],
): Promise<boolean> {
  if (tagIds.length === 0) return true;
  const rows = await db
    .select({ id: tag.id })
    .from(tag)
    .where(and(eq(tag.user_id, userId), inArray(tag.id, tagIds)));
  return rows.length === new Set(tagIds).size;
}

export async function setTransactionTags(
  db: Queryable,
  transactionId: number,
  tagIds: number[],
): Promise<void> {
  await db.delete(transactionTag).where(eq(transactionTag.transaction_id, transactionId));
  if (tagIds.length === 0) return;
  await db
    .insert(transactionTag)
    .values(tagIds.map((tag_id) => ({ transaction_id: transactionId, tag_id })));
}
