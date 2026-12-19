import { and, eq, inArray, or } from "drizzle-orm";

import { account } from "../../db/schema/accounts";
import { user } from "../../db/schema/auth";
import { category } from "../../db/schema/categories";
import { merchant } from "../../db/schema/merchants";
import { transactionTag } from "../../db/schema/tags";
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
import { applyRules, loadRules } from "./match-rules";
import { isCopiedText, merchantNameFrom, merchantText } from "./merchant-name";
import { parseDescription } from "./parse-description";
import { tidyMerchants } from "./tidy-merchants";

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
  rule_id: number | null;
  merchant_id: number | null;
  merchant_by_rule: boolean;
  merchant_before_rule: number | null;
};

const MAX_PASSES = 3;

/**
 * Sorts out what each transaction really is, using only the user's own data, their rules and the
 * built-in merchant list. Anything the user has reviewed is left exactly as they set it.
 *
 * A rule is asked again on every run, so its category, name and tags follow the rule when it
 * changes, and go back to what they were when the rule is gone.
 */
export async function enrichUserTransactions(
  db: Database,
  userId: string,
  pass = 1,
): Promise<EnrichmentResult> {
  // First, so that everything below sees each shop once, under one name.
  const moved = await tidyMerchants(db, userId);
  const [rows, categories, merchants, owner, links, rules] = await Promise.all([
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
        ruleId: transaction.rule_id,
        merchantId: transaction.merchant_id,
        merchantByRule: transaction.merchant_by_rule,
        merchantBeforeRule: transaction.merchant_before_rule,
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
    loadRules(db, userId, { enabledOnly: true }),
  ]);

  const result: EnrichmentResult = { updated: moved, transfers: 0, refunds: 0, recategorized: 0 };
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
  const decided = new Map<number, Decided>();
  const chosen = new Map<number, Map<number, number>>();
  // Guesses for the same shop. Kept apart, or one wrong guess would confirm itself forever.
  const guessed = { known: new Map(), history: new Map(), ai: new Map() } satisfies Record<
    string,
    Map<number, Map<number, number>>
  >;
  for (const row of rows) {
    if (row.merchantId == null) continue;
    const seen = direction.get(row.merchantId) ?? { out: 0, in: 0 };
    // Money back is left out, or linking a refund to its shop would undo itself on the next run.
    if (Number(row.amount) < 0) seen.out += 1;
    else if (row.kind !== "refund") seen.in += 1;
    direction.set(row.merchantId, seen);
    if (row.categoryId == null || !isExpenseCategory(row.categoryId)) continue;
    // What a rule chose says nothing about the shop: without the rule it has to be found again.
    if (row.categorySource === "rule" && !row.reviewedAt) continue;
    // Made for one payment only.
    if (row.categorySource === "exception") continue;
    if (row.reviewedAt) {
      const choice: Decided = {
        categoryId: row.categoryId,
        isChosen: row.categorySource === "user",
        at: row.reviewedAt.getTime(),
        id: row.id,
      };
      if (isNewer(choice, decided.get(row.merchantId))) decided.set(row.merchantId, choice);
    }
    if (Number(row.amount) < 0 && !isOther(row.categoryId)) {
      const source = row.categorySource;
      const isGuess = source === "known" || source === "history" || source === "ai";
      count(isGuess ? guessed[source] : chosen, row.merchantId, row.categoryId);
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

  /** The merchant it has without its rule, which is what the rules get to see. */
  const ownMerchant = (row: (typeof rows)[number]) =>
    row.merchantByRule ? row.merchantBeforeRule : row.merchantId;
  /** Whether what is filled in as the shop isn't one, so it has to be found again. */
  const hasPlaceholder = (row: (typeof rows)[number]) => {
    const id = ownMerchant(row);
    const name = id != null ? merchantById.get(id) : undefined;
    return (
      name != null &&
      (PLACEHOLDER_MERCHANTS.has(name.toLowerCase()) ||
        TRIP_CODE.test(name) ||
        (Number(row.amount) > 0 && isCopiedText(name, row.description)))
    );
  };

  const nameCounts = new Map<string, number>();
  for (const row of rows) {
    if (ownMerchant(row) != null && !hasPlaceholder(row)) continue;
    const amount = Number(row.amount);
    const text = merchantText(parseDescription(row.description, amount), amount);
    const name = text && merchantNameFrom(text)?.toLowerCase();
    if (name) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  }

  const newMerchants = new Map<string, { name: string; domain: string | null }>();
  const planned: { row: (typeof rows)[number]; patch: Patch; newMerchant: string | null }[] = [];
  const transferCategory = categoryIdByName.get("Transfers");
  const wantedTags: { transaction_id: number; tag_id: number }[] = [];

  for (const row of rows) {
    if (row.reviewedAt) continue;
    const amount = Number(row.amount);
    const own = ownMerchant(row);
    const merchantName = own != null ? (merchantById.get(own) ?? null) : null;
    const isPlaceholder = hasPlaceholder(row);
    const seen = own != null ? direction.get(own) : undefined;
    // What it had before any rule. The rules are asked again further down.
    const wasRuled = row.categorySource === "rule";
    const had = wasRuled ? null : row.categoryId;

    const classified = classifyKind({
      description: row.description,
      amount,
      merchantName,
      categoryName: had != null ? (categoryById.get(had)?.name ?? null) : null,
      ownerName: owner[0]?.name ?? null,
      merchantIsUsuallyExpense:
        !isPlaceholder && seen != null && seen.out >= 2 && seen.out > seen.in * 2,
    });
    const isInvestmentIncome = amount > 0 && INVESTMENT_INCOME.test(row.description);
    let { kind } = classified;
    const { parsed } = classified;

    let merchantId = own;
    let newMerchant: string | null = null;
    let isGuessedRefund = false;
    const known = findKnownMerchant(parsed.text);
    const mentioned = () => namedMerchants.find((item) => item.match.test(parsed.text))?.id ?? null;

    const isSalary = amount > 0 && SALARY.test(row.description);

    // Someone paying you back through their own bank, with only a note such as "Uber Eats", or
    // money from a shop that is filed where the shop's payments go. Wages are never that, also
    // when the employer is a shop.
    if (
      kind === "standard" &&
      amount > 0 &&
      !isInvestmentIncome &&
      !isSalary &&
      (isOther(had) || isExpenseCategory(had)) &&
      (known || mentioned())
    ) {
      kind = "refund";
      isGuessedRefund = true;
    }

    if (parsed.via || isPlaceholder || (kind === "refund" && known)) {
      merchantId = known
        ? (merchantIdByName.get(known.name.toLowerCase()) ?? null)
        : (mentioned() ?? (isPlaceholder || parsed.via !== "refund" ? null : own));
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

    const ruled = applyRules(
      rules,
      {
        accountId: row.accountId,
        amount,
        description: row.description,
        merchantName:
          newMerchant ?? (merchantId != null ? merchantById.get(merchantId) : null) ?? null,
      },
      (id) => categoryById.has(id),
    );
    const ownName = newMerchant ?? (merchantId != null ? merchantById.get(merchantId) : null);
    const isRenamed =
      ruled.merchantName != null && ruled.merchantName.toLowerCase() !== ownName?.toLowerCase();
    if (isRenamed) {
      merchantId = merchantIdByName.get(ruled.merchantName!.toLowerCase()) ?? null;
      newMerchant = merchantId == null ? ruled.merchantName : null;
    }
    for (const tag_id of ruled.tagIds) wantedTags.push({ transaction_id: row.id, tag_id });
    // Filing it under Transfers is how a rule says the money stayed the user's own.
    if (ruled.categoryId != null && ruled.categoryId === transferCategory) kind = "transfer";
    // Nor is it money back when a rule calls it income.
    else if (isGuessedRefund && ruled.categoryId != null && !isExpenseCategory(ruled.categoryId)) {
      kind = "standard";
    }

    let categoryId = ruled.categoryId ?? had;
    let source: CategorySource | null =
      ruled.categoryId != null ? "rule" : wasRuled ? null : row.categorySource;
    // What a rule chose stays, also for a transfer.
    const isRuled = ruled.categoryId != null;
    const useCategory = (id: number | null | undefined, from: CategorySource) => {
      if (isRuled) return true;
      if (id == null || id === categoryId) return id != null;
      categoryId = id;
      source = from;
      return true;
    };

    if (kind === "transfer") {
      useCategory(categoryIdByName.get("Transfers"), "known");
    } else if (kind === "standard" && isSalary) {
      if (isOther(categoryId) || isExpenseCategory(categoryId)) {
        useCategory(categoryIdByName.get("Salary"), "known");
      }
    } else if (isInvestmentIncome) {
      if (isOther(categoryId) || isExpenseCategory(categoryId)) {
        useCategory(categoryIdByName.get("Investments"), "known");
      }
    } else if (!isRuled) {
      const isSpending = amount < 0 || kind === "refund";
      const learned = isSpending && merchantId != null ? decided.get(merchantId)?.categoryId : null;
      const needsCategory =
        isOther(categoryId) ||
        (isSpending && !isExpenseCategory(categoryId)) ||
        source === "known" ||
        source === "history" ||
        // Money coming back belongs wherever it was spent, whatever an earlier guess said.
        kind === "refund";

      if (learned != null) {
        useCategory(learned, "history");
      } else if (isSpending && needsCategory) {
        const brand = brandCategory(parsed.text) ?? (merchantName && brandCategory(merchantName));
        const keyword = categoryFromKeywords(parsed.text);
        const sameShop = (counts: Map<number, Map<number, number>>) =>
          merchantId != null ? mostCommon(counts.get(merchantId)) : null;
        const found =
          useCategory(sameShop(chosen), "history") ||
          useCategory(known && categoryIdByName.get(known.category), "known") ||
          useCategory(brand ? categoryIdByName.get(brand) : null, "known") ||
          useCategory(keyword ? categoryIdByName.get(keyword) : null, "known") ||
          useCategory(sameShop(guessed.known), "known") ||
          useCategory(sameShop(guessed.history), "history") ||
          useCategory(sameShop(guessed.ai), "ai");
        // A refund never belongs in an income category, even when we can't place it.
        if (!found && categoryId != null && !isExpenseCategory(categoryId)) {
          useCategory(categoryIdByName.get("Other Expenses"), "known");
        }
      }
    }

    planned.push({
      row,
      newMerchant,
      patch: {
        kind,
        category_id: categoryId,
        category_source: source,
        rule_id: ruled.ruleId,
        merchant_id: merchantId,
        merchant_by_rule: isRenamed,
        merchant_before_rule: isRenamed ? own : null,
      },
    });
  }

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

  // A name a rule replaced was never used, and isn't made.
  const needed = new Set(planned.map((item) => item.newMerchant?.toLowerCase()));
  for (const key of newMerchants.keys()) {
    if (!needed.has(key)) newMerchants.delete(key);
  }
  for (const { newMerchant } of planned) {
    const key = newMerchant?.toLowerCase();
    if (key && !newMerchants.has(key)) newMerchants.set(key, { name: newMerchant!, domain: null });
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

  const changedIds = new Set<number>();
  const groups = new Map<string, { patch: Patch; ids: number[] }>();
  for (const { row, patch } of planned) {
    if (patch.kind === "transfer") result.transfers += 1;
    if (patch.kind === "refund") result.refunds += 1;
    if (
      patch.kind === row.kind &&
      patch.category_id === row.categoryId &&
      patch.category_source === row.categorySource &&
      patch.rule_id === row.ruleId &&
      patch.merchant_id === row.merchantId &&
      patch.merchant_by_rule === row.merchantByRule &&
      patch.merchant_before_rule === row.merchantBeforeRule
    ) {
      continue;
    }
    if (patch.category_id !== row.categoryId) result.recategorized += 1;
    result.updated += 1;
    changedIds.add(row.id);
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

  // Tags follow the rules too: added where one asks for them, taken off where none does any more.
  const wantedTagIds = [...new Set(wantedTags.map((item) => item.tag_id))];
  const tagged = await db
    .select({
      transaction_id: transactionTag.transaction_id,
      tag_id: transactionTag.tag_id,
      by_rule: transactionTag.by_rule,
    })
    .from(transactionTag)
    .innerJoin(transaction, eq(transactionTag.transaction_id, transaction.id))
    .innerJoin(account, eq(transaction.account_id, account.id))
    .where(
      and(
        eq(account.user_id, userId),
        or(
          eq(transactionTag.by_rule, true),
          wantedTagIds.length ? inArray(transactionTag.tag_id, wantedTagIds) : undefined,
        ),
      ),
    );
  const pair = (item: { transaction_id: number; tag_id: number }) =>
    `${item.transaction_id}:${item.tag_id}`;
  const hasTag = new Set(tagged.map(pair));
  const wantsTag = new Set(wantedTags.map(pair));
  const missing = wantedTags.filter((item) => !hasTag.has(pair(item)));
  const stale = tagged.filter(
    (item) => item.by_rule && plannedById.has(item.transaction_id) && !wantsTag.has(pair(item)),
  );
  for (let i = 0; i < missing.length; i += UPDATE_CHUNK) {
    await db
      .insert(transactionTag)
      .values(missing.slice(i, i + UPDATE_CHUNK).map((item) => ({ ...item, by_rule: true })))
      .onConflictDoNothing();
  }
  for (const [tagId, items] of Map.groupBy(stale, (item) => item.tag_id)) {
    await db.delete(transactionTag).where(
      and(
        eq(transactionTag.tag_id, tagId),
        eq(transactionTag.by_rule, true),
        inArray(
          transactionTag.transaction_id,
          items.map((item) => item.transaction_id),
        ),
      ),
    );
  }
  for (const { transaction_id } of [...missing, ...stale]) {
    if (!changedIds.has(transaction_id)) result.updated += 1;
    changedIds.add(transaction_id);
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
  // Other payments may mention a shop that has only just been added.
  if (newMerchants.size && pass < MAX_PASSES) {
    const next = await enrichUserTransactions(db, userId, pass + 1);
    return {
      ...next,
      updated: result.updated + next.updated,
      recategorized: result.recategorized + next.recategorized,
    };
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

/** What the user said about a payment at a shop. */
type Decided = { categoryId: number; isChosen: boolean; at: number; id: number };

/** The newest choice counts, and a category they picked says more than one they left as it was. */
function isNewer(choice: Decided, than: Decided | undefined): boolean {
  if (!than) return true;
  if (choice.isChosen !== than.isChosen) return choice.isChosen;
  return choice.at !== than.at ? choice.at > than.at : choice.id > than.id;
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
