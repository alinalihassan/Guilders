import { and, eq, sql } from "drizzle-orm";

import { category } from "../db/schema/categories";
import { transaction } from "../db/schema/transactions";
import type { Database } from "./db";

/** Why a category can't move under this parent, or null when it can. */
export async function categoryParentProblem(
  db: Database,
  userId: string,
  id: number,
  parentId: number,
): Promise<"missing" | "loop" | null> {
  const all = await db.query.category.findMany({
    where: { user_id: userId },
    columns: { id: true, parent_id: true },
  });
  const parentOf = new Map(all.map((item) => [item.id, item.parent_id]));
  if (!parentOf.has(parentId)) return "missing";
  for (
    let ancestor: number | null | undefined = parentId;
    ancestor != null;
    ancestor = parentOf.get(ancestor)
  ) {
    if (ancestor === id) return "loop";
  }
  return null;
}

/** Nothing is lost: payments move up to the parent, or go back to needing a category. */
export async function deleteCategory(
  db: Database,
  userId: string,
  { id, parent_id }: { id: number; parent_id: number | null },
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(transaction)
      .set(
        parent_id != null
          ? { category_id: parent_id, updated_at: new Date() }
          : {
              category_id: null,
              category_source: null,
              // Still a transfer or a refund when someone said so.
              reviewed_at: sql`case when ${transaction.kind} = 'standard' then null else ${transaction.reviewed_at} end`,
              updated_at: new Date(),
            },
      )
      .where(eq(transaction.category_id, id));
    await tx
      .update(category)
      .set({ parent_id, updated_at: new Date() })
      .where(and(eq(category.user_id, userId), eq(category.parent_id, id)));
    await tx.delete(category).where(and(eq(category.id, id), eq(category.user_id, userId)));
  });
}
