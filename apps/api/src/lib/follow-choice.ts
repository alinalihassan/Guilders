import { and, eq, inArray, isNotNull, isNull, lt, ne, or, type SQL, sql } from "drizzle-orm";

import { account } from "../db/schema/accounts";
import { category } from "../db/schema/categories";
import { transaction } from "../db/schema/transactions";
import type { Database } from "./db";

/**
 * What goes along when the user files these payments: the other spending at the same shops that
 * they didn't sort themselves and no rule files. The next enrichment would do the same.
 */
export async function followersOf(
  db: Database,
  userId: string,
  ids: number[],
  categoryId: number,
): Promise<SQL | undefined> {
  const isSpending = or(
    eq(transaction.kind, "refund"),
    and(eq(transaction.kind, "standard"), lt(transaction.amount, "0")),
  );
  const shops = await db
    .selectDistinct({ id: transaction.merchant_id })
    .from(transaction)
    .innerJoin(category, eq(category.id, categoryId))
    .where(
      and(
        inArray(transaction.id, ids),
        isNotNull(transaction.merchant_id),
        isSpending,
        eq(category.classification, "expense"),
      ),
    );
  if (!shops.length) return undefined;
  return and(
    inArray(
      transaction.merchant_id,
      shops.map((item) => item.id!),
    ),
    isNull(transaction.reviewed_at),
    or(isNull(transaction.category_source), ne(transaction.category_source, "rule")),
    isSpending,
    sql`${transaction.category_id} is distinct from ${categoryId}`,
    inArray(
      transaction.account_id,
      db.select({ id: account.id }).from(account).where(eq(account.user_id, userId)),
    ),
  );
}

/** Files them. */
export async function moveFollowers(
  db: Database,
  followers: SQL,
  categoryId: number,
): Promise<void> {
  await db
    .update(transaction)
    .set({ category_id: categoryId, category_source: "history", updated_at: new Date() })
    .where(followers);
}
