import { and, eq, inArray, isNull, ne, or } from "drizzle-orm";

import { transaction } from "../db/schema/transactions";
import { transfer } from "../db/schema/transfers";
import type { Queryable } from "./balances";
import type { Database } from "./db";
import { enrichUserTransactions } from "./enrichment/run";

/** Takes transactions out of their transfers, and gives back the other sides. */
export async function unlinkTransfers(db: Queryable, ids: number[]): Promise<number[]> {
  if (!ids.length) return [];
  const removed = await db
    .delete(transfer)
    .where(or(inArray(transfer.outflow_id, ids), inArray(transfer.inflow_id, ids)))
    .returning();
  const own = new Set(ids);
  return removed.flatMap((item) => [item.outflow_id, item.inflow_id]).filter((id) => !own.has(id));
}

/**
 * The other half of a transfer that is gone isn't a transfer any more. Works out again what it is,
 * unless the user or one of their rules decided.
 */
export async function reconsider(db: Database, userId: string, ids: number[]): Promise<void> {
  if (!ids.length) return;
  const changed = await db
    .update(transaction)
    .set({ kind: "standard", category_id: null, category_source: null, updated_at: new Date() })
    .where(
      and(
        inArray(transaction.id, ids),
        eq(transaction.kind, "transfer"),
        isNull(transaction.reviewed_at),
        or(isNull(transaction.category_source), ne(transaction.category_source, "rule")),
      ),
    )
    .returning({ id: transaction.id });
  if (changed.length) await enrichUserTransactions(db, userId);
}
