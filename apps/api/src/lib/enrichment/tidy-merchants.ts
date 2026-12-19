import { and, eq, inArray, isNotNull, isNull, like } from "drizzle-orm";

import { account } from "../../db/schema/accounts";
import { merchant } from "../../db/schema/merchants";
import { recurringDecision, recurringPlan } from "../../db/schema/recurring";
import { rule } from "../../db/schema/rules";
import { transaction } from "../../db/schema/transactions";
import type { Database } from "../db";
import { normalizeName } from "./brands";
import { tidyMerchantName } from "./tidy-name";

type Item = { id: number; name: string; logo: string | null };

/**
 * Banks write one shop in many ways. This gives each the name people know it by and puts the
 * spellings together. A name the user typed, or a merchant with their own logo, is left alone,
 * and so is every payment they reviewed. Returns how many payments moved to another merchant.
 */
export async function tidyMerchants(db: Database, userId: string): Promise<number> {
  const merchants: Item[] = await db
    .select({ id: merchant.id, name: merchant.name, logo: merchant.logo_url })
    .from(merchant)
    .where(eq(merchant.user_id, userId));
  const messy = merchants.filter(
    (item) => tidyMerchantName(item.name) !== item.name && !item.logo?.includes("/api/document/"),
  );
  if (!messy.length) return 0;
  // Nor is a name the user gave in a rule.
  const given = new Set(
    (
      await db
        .select({ name: rule.rename_merchant })
        .from(rule)
        .where(and(eq(rule.user_id, userId), isNotNull(rule.rename_merchant)))
    ).map(({ name }) => name!.trim().toLowerCase()),
  );

  const payments = await db
    .select({
      merchantId: transaction.merchant_id,
      description: transaction.description,
    })
    .from(transaction)
    .innerJoin(account, eq(transaction.account_id, account.id))
    .where(
      and(
        eq(account.user_id, userId),
        inArray(
          transaction.merchant_id,
          messy.map((item) => item.id),
        ),
      ),
    );
  const textsByMerchant = Map.groupBy(payments, (row) => row.merchantId);
  const size = (item: Item) => textsByMerchant.get(item.id)?.length ?? 0;
  const isFromBank = (item: Item) => {
    const name = normalizeName(item.name);
    return (textsByMerchant.get(item.id) ?? []).some((row) =>
      normalizeName(row.description).includes(name),
    );
  };

  const byName = new Map(merchants.map((item) => [item.name.toLowerCase(), item]));
  const renamed = new Set<number>();
  let moved = 0;
  // The spelling with the most payments keeps its place, and the others join it.
  const ours = messy
    .filter((item) => !given.has(item.name.toLowerCase()) && isFromBank(item))
    .toSorted((a, b) => size(b) - size(a));
  for (const item of ours) {
    const name = tidyMerchantName(item.name);
    const same = byName.get(name.toLowerCase());
    if (!same || same.id === item.id) {
      await db.update(merchant).set({ name }).where(eq(merchant.id, item.id));
      byName.set(name.toLowerCase(), { ...item, name });
      renamed.add(item.id);
      continue;
    }
    moved += await mergeMerchants(db, userId, item.id, same.id);
    renamed.add(same.id);
  }
  // The model gave up on the bank's spelling. It may know the name people use.
  if (renamed.size) {
    await db
      .update(transaction)
      .set({ category_source: null })
      .where(
        and(
          inArray(transaction.merchant_id, [...renamed]),
          eq(transaction.category_source, "ai"),
          isNull(transaction.category_id),
          isNull(transaction.reviewed_at),
        ),
      );
  }
  return moved;
}

/** Moves everything of one merchant to another. Without `reviewed`, what the user checked stays. */
export async function mergeMerchants(
  db: Database,
  userId: string,
  from: number,
  into: number,
  options: { reviewed?: boolean } = {},
): Promise<number> {
  const open = options.reviewed ? undefined : isNull(transaction.reviewed_at);
  const rows = await db
    .update(transaction)
    .set({ merchant_id: into })
    .where(and(eq(transaction.merchant_id, from), open))
    .returning({ id: transaction.id });
  await db
    .update(transaction)
    .set({ merchant_before_rule: into })
    .where(and(eq(transaction.merchant_before_rule, from), open));
  const [left] = await db
    .select({ id: transaction.id })
    .from(transaction)
    .where(eq(transaction.merchant_id, from))
    .limit(1);
  if (left) return rows.length;

  // What the user said about its bills goes along. The key starts with the merchant.
  const decisions = await db
    .select()
    .from(recurringDecision)
    .where(and(eq(recurringDecision.user_id, userId), like(recurringDecision.key, `${from}:%`)));
  if (decisions.length) {
    await db
      .insert(recurringDecision)
      .values(decisions.map((item) => ({ ...item, key: item.key.replace(/^\d+/, String(into)) })))
      .onConflictDoNothing();
  }
  await db
    .update(recurringPlan)
    .set({ merchant_id: into })
    .where(eq(recurringPlan.merchant_id, from));
  await db.delete(merchant).where(eq(merchant.id, from));
  return rows.length;
}
