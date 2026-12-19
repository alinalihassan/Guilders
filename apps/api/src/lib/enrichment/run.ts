import { eq, inArray } from "drizzle-orm";

import { account } from "../../db/schema/accounts";
import { user } from "../../db/schema/auth";
import { category } from "../../db/schema/categories";
import { merchant } from "../../db/schema/merchants";
import {
  type CategorySource,
  transaction,
  type TransactionKind,
} from "../../db/schema/transactions";
import { transfer } from "../../db/schema/transfers";
import type { Database } from "../db";
import { websiteToLogoUrl } from "../enrich-transaction";
import { brandCategory, brandSite } from "./brands";
import { classifyKind, findTransferPairs, INVESTMENT_INCOME, SALARY } from "./classify";
import { categoryFromKeywords, findKnownMerchant } from "./known-merchants";
import { isCopiedText, merchantNameFrom, merchantText } from "./merchant-name";
import { parseDescription } from "./parse-description";

/** Names banks and earlier syncs used in place of the real merchant. */
const PLACEHOLDER_MERCHANTS = new Set(["refund", "betaalverzoek", "tikkie", "payment request"]);
/** The code OVpay gives a trip, which used to make a new merchant every time. */
const TRIP_CODE = /^nlov[a-z\d]{8,}$/i;
const UPDATE_CHUNK = 1000;

export type EnrichmentResult = {
  updated: number;
  transfers: number;
  refunds: number;
  recategorized: number;
};

type Patch = {
  kind: TransactionKind;
  category_id: number | null;
  category_source: CategorySource | null;
  merchant_id: number | null;
};

/**
 * Sorts out what each transaction really is, using only the user's own data and the built-in
 * merchant list. Anything the user has reviewed is left exactly as they set it.
 */
export async function enrichUserTransactions(
  db: Database,
  userId: string,
): Promise<EnrichmentResult> {
  const [rows, categories, merchants, owner, links] = await Promise.all([
    db
      .select({
        id: transaction.id,
        accountId: transaction.account_id,
        amount: transaction.amount,
        currency: transaction.currency,
        description: transaction.description,
        timestamp: transaction.timestamp,
        kind: transaction.kind,
        categoryId: transaction.category_id,
        categorySource: transaction.category_source,
        merchantId: transaction.merchant_id,
        reviewedAt: transaction.reviewed_at,
      })
      .from(transaction)
      .innerJoin(account, eq(transaction.account_id, account.id))
      .where(eq(account.user_id, userId)),
    db.select().from(category).where(eq(category.user_id, userId)),
    db
      .select({
        id: merchant.id,
        name: merchant.name,
        logo: merchant.logo_url,
        website: merchant.website_url,
      })
      .from(merchant)
      .where(eq(merchant.user_id, userId)),
    db.select({ name: user.name }).from(user).where(eq(user.id, userId)).limit(1),
    db
      .select({ outflow_id: transfer.outflow_id, inflow_id: transfer.inflow_id })
      .from(transfer)
      .innerJoin(transaction, eq(transfer.outflow_id, transaction.id))
      .innerJoin(account, eq(transaction.account_id, account.id))
      .where(eq(account.user_id, userId)),
  ]);

  const result: EnrichmentResult = { updated: 0, transfers: 0, refunds: 0, recategorized: 0 };
  if (!rows.length) return result;

  const categoryById = new Map(categories.map((item) => [item.id, item]));
  const categoryIdByName = new Map(categories.map((item) => [item.name, item.id]));
  const merchantById = new Map(merchants.map((item) => [item.id, item.name]));
  const merchantIdByName = new Map(merchants.map((item) => [item.name.toLowerCase(), item.id]));
  const isExpenseCategory = (id: number | null) =>
    id != null && categoryById.get(id)?.classification === "expense";
  const isOther = (id: number | null) =>
    id == null || /^other\b/i.test(categoryById.get(id)?.name ?? "");

  // What this user's own history says about each merchant.
  const direction = new Map<number, { out: number; in: number }>();
  const reviewed = new Map<number, Map<number, number>>();
  const spending = new Map<number, Map<number, number>>();
  for (const row of rows) {
    if (row.merchantId == null) continue;
    const seen = direction.get(row.merchantId) ?? { out: 0, in: 0 };
    // Money back is left out, or linking a refund to its shop would undo itself on the next run.
    if (Number(row.amount) < 0) seen.out += 1;
    else if (row.kind !== "refund") seen.in += 1;
    direction.set(row.merchantId, seen);
    if (row.categoryId == null || !isExpenseCategory(row.categoryId)) continue;
    if (row.reviewedAt) count(reviewed, row.merchantId, row.categoryId);
    if (Number(row.amount) < 0 && !isOther(row.categoryId)) {
      count(spending, row.merchantId, row.categoryId);
    }
  }

  // Longest first, so "Uber Eats" is tried before "Uber".
  const namedMerchants = merchants
    .filter((item) => {
      const seen = direction.get(item.id);
      return (
        item.name.length >= 3 &&
        !PLACEHOLDER_MERCHANTS.has(item.name.toLowerCase()) &&
        seen != null &&
        seen.out > seen.in
      );
    })
    .toSorted((a, b) => b.name.length - a.name.length)
    .map((item) => ({ id: item.id, match: wholeWord(item.name) }));

  /** Whether what is filled in as the shop isn't one, so it has to be found again. */
  const hasPlaceholder = (row: (typeof rows)[number]) => {
    const name = row.merchantId != null ? merchantById.get(row.merchantId) : undefined;
    return (
      name != null &&
      (PLACEHOLDER_MERCHANTS.has(name.toLowerCase()) ||
        TRIP_CODE.test(name) ||
        (Number(row.amount) > 0 && isCopiedText(name, row.description)))
    );
  };

  const nameCounts = new Map<string, number>();
  for (const row of rows) {
    if (row.merchantId != null && !hasPlaceholder(row)) continue;
    const amount = Number(row.amount);
    const text = merchantText(parseDescription(row.description, amount), amount);
    const name = text && merchantNameFrom(text)?.toLowerCase();
    if (name) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  }

  const newMerchants = new Map<string, { name: string; domain: string | null }>();
  const planned: { row: (typeof rows)[number]; patch: Patch; newMerchant: string | null }[] = [];

  for (const row of rows) {
    if (row.reviewedAt) continue;
    const amount = Number(row.amount);
    const merchantName = row.merchantId != null ? (merchantById.get(row.merchantId) ?? null) : null;
    const isPlaceholder = hasPlaceholder(row);
    const seen = row.merchantId != null ? direction.get(row.merchantId) : undefined;

    const classified = classifyKind({
      description: row.description,
      amount,
      merchantName,
      categoryName:
        row.categoryId != null ? (categoryById.get(row.categoryId)?.name ?? null) : null,
      ownerName: owner[0]?.name ?? null,
      merchantIsUsuallyExpense:
        !isPlaceholder && seen != null && seen.out >= 2 && seen.out > seen.in * 2,
    });
    const isInvestmentIncome = amount > 0 && INVESTMENT_INCOME.test(row.description);
    let { kind } = classified;
    const { parsed } = classified;

    let merchantId = row.merchantId;
    let newMerchant: string | null = null;
    const known = findKnownMerchant(parsed.text);
    const mentioned = () => namedMerchants.find((item) => item.match.test(parsed.text))?.id ?? null;

    // Someone paying you back through their own bank, with only a note such as "Uber Eats".
    if (
      kind === "standard" &&
      amount > 0 &&
      !isInvestmentIncome &&
      // Once it is one it stays one, also when it has the category of the shop by then.
      (isOther(row.categoryId) || (row.kind === "refund" && isExpenseCategory(row.categoryId))) &&
      (known || mentioned())
    ) {
      kind = "refund";
    }

    if (parsed.via || isPlaceholder || (kind === "refund" && known)) {
      merchantId = known
        ? (merchantIdByName.get(known.name.toLowerCase()) ?? null)
        : (mentioned() ?? (isPlaceholder || parsed.via !== "refund" ? null : row.merchantId));
      if (known && merchantId == null) {
        newMerchant = known.name;
        newMerchants.set(known.name.toLowerCase(), known);
      }
    }

    // Imported rows arrive without a merchant. One-off names are left as plain descriptions.
    if (
      merchantId == null &&
      newMerchant == null &&
      kind !== "transfer" &&
      !parsed.via &&
      !isInvestmentIncome
    ) {
      const text = merchantText(parsed, amount);
      const derived = text && merchantNameFrom(text);
      const key = known?.name.toLowerCase() ?? derived?.toLowerCase();
      merchantId = key ? (merchantIdByName.get(key) ?? null) : null;
      if (merchantId == null) merchantId = mentioned();
      if (merchantId == null && known) {
        newMerchant = known.name;
        newMerchants.set(known.name.toLowerCase(), known);
      } else if (
        merchantId == null &&
        derived &&
        (nameCounts.get(derived.toLowerCase()) ?? 0) > 1
      ) {
        newMerchant = derived;
        newMerchants.set(derived.toLowerCase(), { name: derived, domain: null });
      }
    }

    let categoryId = row.categoryId;
    let source = row.categorySource;
    // What a rule chose stays, also for a transfer.
    const isRuled = source === "rule" && categoryId != null;
    const useCategory = (id: number | null | undefined, from: CategorySource) => {
      if (isRuled) return true;
      if (id == null || id === categoryId) return id != null;
      categoryId = id;
      source = from;
      return true;
    };

    if (kind === "transfer") {
      useCategory(categoryIdByName.get("Transfers"), "known");
    } else if (kind === "standard" && amount > 0 && SALARY.test(row.description)) {
      if (isOther(categoryId)) useCategory(categoryIdByName.get("Salary"), "known");
    } else if (isInvestmentIncome) {
      if (isOther(categoryId)) useCategory(categoryIdByName.get("Investments"), "known");
    } else if (!isRuled) {
      const isSpending = amount < 0 || kind === "refund";
      const learned =
        isSpending && merchantId != null ? mostCommon(reviewed.get(merchantId)) : null;
      const needsCategory =
        isOther(categoryId) ||
        (isSpending && !isExpenseCategory(categoryId)) ||
        source === "known" ||
        // Money coming back belongs wherever it was spent, whatever an earlier guess said.
        kind === "refund";

      if (learned != null) {
        useCategory(learned, "history");
      } else if (isSpending && needsCategory) {
        const brand = brandCategory(parsed.text) ?? (merchantName && brandCategory(merchantName));
        const keyword = categoryFromKeywords(parsed.text);
        const found =
          useCategory(
            merchantId != null ? mostCommon(spending.get(merchantId)) : null,
            "history",
          ) ||
          useCategory(known && categoryIdByName.get(known.category), "known") ||
          useCategory(brand ? categoryIdByName.get(brand) : null, "known") ||
          useCategory(keyword ? categoryIdByName.get(keyword) : null, "known");
        // A refund never belongs in an income category, even when we can't place it.
        if (!found && categoryId != null && !isExpenseCategory(categoryId)) {
          useCategory(categoryIdByName.get("Other Expenses"), "known");
        }
      }
    }

    planned.push({
      row,
      newMerchant,
      patch: { kind, category_id: categoryId, category_source: source, merchant_id: merchantId },
    });
  }

  const transferCategory = categoryIdByName.get("Transfers");
  const plannedById = new Map(planned.map((item) => [item.row.id, item]));
  const rowById = new Map(rows.map((item) => [item.id, item]));
  // Someone who said it isn't a transfer is right, also when the amounts match.
  const canBeTransfer = (id: number) => {
    const row = rowById.get(id);
    return row != null && (row.reviewedAt == null || row.kind === "transfer");
  };
  const linked = links
    .map((item): [number, number] => [item.outflow_id, item.inflow_id])
    .filter((pair) => pair.every(canBeTransfer));
  const isLinked = new Set(linked.flat());
  const pairs = findTransferPairs(
    rows
      .filter(
        ({ id }) =>
          !isLinked.has(id) && canBeTransfer(id) && plannedById.get(id)?.patch.kind !== "refund",
      )
      .map((row) => ({
        id: row.id,
        accountId: row.accountId,
        amount: Number(row.amount),
        currency: row.currency,
        description: row.description,
        time: row.timestamp.getTime(),
      })),
  );
  // Two rows that cancel out in one account are a payment that was turned back, with no other side.
  const newLinks = pairs.filter(
    ([out, into]) => rowById.get(out)!.accountId !== rowById.get(into)!.accountId,
  );
  for (const id of [...linked, ...pairs].flat()) {
    const item = plannedById.get(id);
    if (!item) continue;
    const { patch } = item;
    patch.kind = "transfer";
    const isRuled = patch.category_source === "rule" && patch.category_id != null;
    if (transferCategory != null && !isRuled && patch.category_id !== transferCategory) {
      patch.category_id = transferCategory;
      patch.category_source = "known";
    }
  }

  if (newMerchants.size) {
    await db
      .insert(merchant)
      .values(
        [...newMerchants.values()].map(({ name, domain }) => ({
          user_id: userId,
          name,
          ...siteFields(domain ?? brandSite(name)),
        })),
      )
      .onConflictDoNothing();
    const added = await db
      .select({ id: merchant.id, name: merchant.name })
      .from(merchant)
      .where(eq(merchant.user_id, userId));
    const idByName = new Map(added.map((item) => [item.name.toLowerCase(), item.id]));
    for (const item of planned) {
      if (item.newMerchant) {
        item.patch.merchant_id = idByName.get(item.newMerchant.toLowerCase()) ?? null;
      }
    }
  }

  const groups = new Map<string, { patch: Patch; ids: number[] }>();
  for (const { row, patch } of planned) {
    if (patch.kind === "transfer") result.transfers += 1;
    if (patch.kind === "refund") result.refunds += 1;
    if (
      patch.kind === row.kind &&
      patch.category_id === row.categoryId &&
      patch.category_source === row.categorySource &&
      patch.merchant_id === row.merchantId
    ) {
      continue;
    }
    if (patch.category_id !== row.categoryId) result.recategorized += 1;
    result.updated += 1;
    const key = Object.values(patch).join("|");
    const group = groups.get(key);
    if (group) group.ids.push(row.id);
    else groups.set(key, { patch, ids: [row.id] });
  }

  const now = new Date();
  for (let i = 0; i < newLinks.length; i += UPDATE_CHUNK) {
    await db
      .insert(transfer)
      .values(
        newLinks
          .slice(i, i + UPDATE_CHUNK)
          .map(([outflow_id, inflow_id]) => ({ outflow_id, inflow_id })),
      )
      .onConflictDoNothing();
  }
  for (const { patch, ids } of groups.values()) {
    for (let i = 0; i < ids.length; i += UPDATE_CHUNK) {
      await db
        .update(transaction)
        .set({ ...patch, updated_at: now })
        .where(inArray(transaction.id, ids.slice(i, i + UPDATE_CHUNK)));
    }
  }

  await addLogos(
    db,
    merchants.filter((item) => !item.logo && !item.website),
  );

  const inUse = new Set(
    rows.map(
      (row) => (plannedById.get(row.id)?.patch ?? { merchant_id: row.merchantId }).merchant_id,
    ),
  );
  const incoming = new Set(
    rows
      .filter((row) => Number(row.amount) > 0)
      .map((row) => row.description.replace(/\s+/g, " ").trim().toLowerCase()),
  );
  const leftovers = merchants.filter(
    ({ id, name }) =>
      !inUse.has(id) &&
      (TRIP_CODE.test(name) ||
        /^refund: /i.test(name) ||
        (incoming.has(name.toLowerCase()) && isCopiedText(name, name))),
  );
  if (leftovers.length) {
    await db.delete(merchant).where(
      inArray(
        merchant.id,
        leftovers.map((item) => item.id),
      ),
    );
  }
  return result;
}

function siteFields(domain: string | null) {
  return { logo_url: websiteToLogoUrl(domain), website_url: domain && `https://${domain}` };
}

/** For merchants that came from a bank, which only gives a name. */
async function addLogos(db: Database, merchants: { id: number; name: string }[]): Promise<void> {
  const bySite = Map.groupBy(merchants, (item) => brandSite(item.name));
  for (const [site, items] of bySite) {
    if (!site) continue;
    await db
      .update(merchant)
      .set(siteFields(site))
      .where(
        inArray(
          merchant.id,
          items.map((item) => item.id),
        ),
      );
  }
}

function count(target: Map<number, Map<number, number>>, key: number, value: number) {
  const inner = target.get(key) ?? new Map<number, number>();
  inner.set(value, (inner.get(value) ?? 0) + 1);
  target.set(key, inner);
}

function mostCommon(counts: Map<number, number> | undefined): number | null {
  let best: number | null = null;
  let bestCount = 0;
  for (const [value, total] of counts ?? []) {
    if (total > bestCount) {
      best = value;
      bestCount = total;
    }
  }
  return best;
}

function wholeWord(value: string): RegExp {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\d])${escaped}(?![\\p{L}\\d])`, "iu");
}
