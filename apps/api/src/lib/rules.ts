import { and, count, desc, eq, inArray, isNull, max, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { account } from "../db/schema/accounts";
import { category } from "../db/schema/categories";
import { merchant } from "../db/schema/merchants";
import { rule, ruleAccount } from "../db/schema/rules";
import { ruleTag, transactionTag } from "../db/schema/tags";
import { type CategorySource, transaction } from "../db/schema/transactions";
import type { Database } from "./db";
import { queueCategories } from "./enrichment/ask-model";
import {
  applyRules,
  hasAction,
  hasCondition,
  loadRules,
  plain,
  type Rule,
  type RuleFields,
  ruleMatches,
} from "./enrichment/match-rules";
import { merchantNameFrom, merchantText } from "./enrichment/merchant-name";
import { parseDescription } from "./enrichment/parse-description";
import { enrichUserTransactions } from "./enrichment/run";
import { ServiceError } from "./service-error";
import { validateTagIds } from "./tags";

type Amount = string | number | null;

export type RuleInput = {
  enabled?: boolean;
  payee_enabled?: boolean;
  payee_match?: Rule["payee_match"];
  payee_value?: string | null;
  amount_enabled?: boolean;
  amount_kind?: Rule["amount_kind"];
  amount_compare?: Rule["amount_compare"];
  amount_value?: Amount;
  amount_value_max?: Amount;
  account_ids?: number[];
  set_category_id?: number | null;
  rename_merchant?: string | null;
  tag_ids?: number[];
};

/** A rule, and how many payments have their category from it. */
export type ListedRule = Rule & { decided: number };
/** A rule that was just saved, and how many payments that changed. */
export type SavedRule = Rule & { changed: number };

const SAMPLES = 8;
const before = alias(merchant, "merchant_before_rule");
const SUGGESTIONS = 6;

export async function listRules(db: Database, userId: string): Promise<ListedRule[]> {
  const [rules, counts] = await Promise.all([
    loadRules(db, userId),
    db
      .select({ id: transaction.rule_id, total: count() })
      .from(transaction)
      .innerJoin(account, eq(transaction.account_id, account.id))
      .where(and(eq(account.user_id, userId), eq(transaction.category_source, "rule")))
      .groupBy(transaction.rule_id),
  ]);
  const decided = new Map(counts.map((item) => [item.id, item.total]));
  return rules.map((item) => ({ ...item, decided: decided.get(item.id) ?? 0 }));
}

export async function createRule(
  db: Database,
  userId: string,
  input: RuleInput,
): Promise<SavedRule> {
  const fields = toFields(input);
  await check(db, userId, fields);
  const [{ last } = { last: null }] = await db
    .select({ last: max(rule.position) })
    .from(rule)
    .where(eq(rule.user_id, userId));
  const { account_ids, tag_ids, ...columns } = fields;
  const [created] = await db
    .insert(rule)
    .values({
      ...columns,
      user_id: userId,
      enabled: input.enabled ?? true,
      position: last == null ? 0 : last + 1,
    })
    .returning({ id: rule.id });
  await setLinks(db, created!.id, account_ids, tag_ids);
  return saved(db, userId, created!.id);
}

export async function updateRule(
  db: Database,
  userId: string,
  id: number,
  input: RuleInput,
): Promise<SavedRule> {
  const existing = await findRule(db, userId, id);
  const fields = toFields(input, existing);
  // Switching a rule on or off works for one that has lost its category too.
  if (Object.keys(input).some((key) => key !== "enabled")) await check(db, userId, fields);
  const { account_ids, tag_ids, ...columns } = fields;
  await db
    .update(rule)
    .set({ ...columns, enabled: input.enabled ?? existing.enabled, updated_at: new Date() })
    .where(eq(rule.id, id));
  await setLinks(db, id, account_ids, tag_ids);
  const result = await saved(db, userId, id);
  if (existing.rename_merchant !== fields.rename_merchant) {
    await dropUnusedName(db, userId, existing.rename_merchant);
  }
  return result;
}

export async function deleteRule(
  db: Database,
  userId: string,
  id: number,
): Promise<{ changed: number }> {
  const existing = await findRule(db, userId, id);
  await db.delete(rule).where(eq(rule.id, id));
  const changed = await runRules(db, userId);
  await dropUnusedName(db, userId, existing.rename_merchant);
  return { changed };
}

/** A name that only a rule used is gone with the rule, unless a payment still has it. */
async function dropUnusedName(db: Database, userId: string, name: string | null): Promise<void> {
  if (!name) return;
  await db.delete(merchant).where(
    and(
      eq(merchant.user_id, userId),
      eq(sql`lower(${merchant.name})`, name.toLowerCase()),
      notExists(
        db
          .select({ id: transaction.id })
          .from(transaction)
          .where(
            or(
              eq(transaction.merchant_id, merchant.id),
              eq(transaction.merchant_before_rule, merchant.id),
            ),
          ),
      ),
    ),
  );
}

/** Rules are tried in the order given. Ones left out keep their place after these. */
export async function reorderRules(
  db: Database,
  userId: string,
  ids: number[],
): Promise<{ changed: number }> {
  const rules = await loadRules(db, userId);
  const known = new Set(rules.map((item) => item.id));
  if (new Set(ids).size !== ids.length || ids.some((id) => !known.has(id))) {
    throw new ServiceError(404, "Rule not found");
  }
  const order = [...ids, ...rules.map((item) => item.id).filter((id) => !ids.includes(id))];
  const now = new Date();
  await db.transaction(async (tx) => {
    for (const [position, id] of order.entries()) {
      if (rules.find((item) => item.id === id)!.position === position) continue;
      await tx.update(rule).set({ position, updated_at: now }).where(eq(rule.id, id));
    }
  });
  return { changed: await runRules(db, userId) };
}

/**
 * Asks every rule again about everything the user hasn't checked themselves, and gives back how
 * many payments that changed.
 */
export async function runRules(db: Database, userId: string): Promise<number> {
  const { updated } = await enrichUserTransactions(db, userId);
  // What a rule let go of may be something the model knows.
  await queueCategories(userId);
  return updated;
}

/**
 * For a transaction that was just added by hand or through the API, so it doesn't wait for the
 * next import or sync. One the user gave a category is theirs and is left alone.
 */
export async function fileNewTransaction(db: Database, userId: string, id: number): Promise<void> {
  const rules = await loadRules(db, userId, { enabledOnly: true });
  if (!rules.length) return;
  const [row] = await db
    .select({
      account_id: transaction.account_id,
      amount: transaction.amount,
      description: transaction.description,
      merchant_id: transaction.merchant_id,
      merchant_name: merchant.name,
    })
    .from(transaction)
    .innerJoin(account, eq(transaction.account_id, account.id))
    .leftJoin(merchant, eq(transaction.merchant_id, merchant.id))
    .where(
      and(eq(transaction.id, id), eq(account.user_id, userId), isNull(transaction.reviewed_at)),
    );
  if (!row) return;
  const outcome = applyRules(rules, {
    accountId: row.account_id,
    amount: Number(row.amount),
    description: row.description,
    merchantName: row.merchant_name,
  });

  let merchantId: number | undefined;
  if (outcome.merchantName && plain(outcome.merchantName) !== plain(row.merchant_name)) {
    await db
      .insert(merchant)
      .values({ user_id: userId, name: outcome.merchantName })
      .onConflictDoNothing();
    const [named] = await db
      .select({ id: merchant.id })
      .from(merchant)
      .where(
        and(
          eq(merchant.user_id, userId),
          eq(sql`lower(${merchant.name})`, outcome.merchantName.toLowerCase()),
        ),
      )
      .limit(1);
    merchantId = named?.id;
  }
  if (outcome.categoryId != null || merchantId != null) {
    const [filed] =
      outcome.categoryId != null
        ? await db
            .select({ name: category.name })
            .from(category)
            .where(eq(category.id, outcome.categoryId))
        : [];
    await db
      .update(transaction)
      .set({
        ...(outcome.categoryId != null && {
          category_id: outcome.categoryId,
          category_source: "rule" as const,
          rule_id: outcome.ruleId,
          ...(filed?.name === "Transfers" && { kind: "transfer" as const }),
        }),
        ...(merchantId != null && {
          merchant_id: merchantId,
          merchant_by_rule: true,
          merchant_before_rule: row.merchant_id,
        }),
        updated_at: new Date(),
      })
      .where(eq(transaction.id, id));
  }
  if (outcome.tagIds.length) {
    await db
      .insert(transactionTag)
      .values(outcome.tagIds.map((tag_id) => ({ transaction_id: id, tag_id, by_rule: true })))
      .onConflictDoNothing();
  }
}

export type RulePreview = {
  /** Every payment the rule matches. */
  count: number;
  /** Ones it would change. */
  changes: number;
  /** Ones that are already as the rule wants them. */
  same: number;
  /** Ones the user sorted themselves, which stay as they are. */
  yours: number;
  /** Ones an earlier rule files somewhere else. */
  earlier: number;
  samples: {
    id: number;
    date: string;
    description: string;
    amount: string;
    currency: string;
    merchant_name: string | null;
    category_id: number | null;
    state: PaymentState;
  }[];
  /** What it does to the payment it is being made from: `missed` when it doesn't fit it. */
  payment: PaymentState | "missed" | null;
};

type PaymentState = "change" | "same" | "yours" | "earlier";

/** What saving this rule would do. `id` is the rule being edited, which it then stands in for. */
export async function previewRule(
  db: Database,
  userId: string,
  input: RuleInput,
  id?: number,
  /** The payment the rule is being made from. */
  transactionId?: number,
): Promise<RulePreview> {
  const draft = { ...toFields(input), id: id ?? -1 };
  const preview: RulePreview = {
    count: 0,
    changes: 0,
    same: 0,
    yours: 0,
    earlier: 0,
    samples: [],
    payment: null,
  };
  if (!hasCondition(draft)) return preview;

  const [rows, others, tagged] = await Promise.all([
    loadPayments(db, userId),
    loadRules(db, userId, { enabledOnly: true }),
    draft.tag_ids.length
      ? db
          .select({ transaction_id: transactionTag.transaction_id, tag_id: transactionTag.tag_id })
          .from(transactionTag)
          .where(inArray(transactionTag.tag_id, draft.tag_ids))
      : [],
  ]);
  const at = others.findIndex((item) => item.id === draft.id);
  const rules: (RuleFields & { id: number })[] =
    at >= 0 ? others.with(at, { ...others[at]!, ...draft }) : [...others, draft];
  const hasTag = new Set(tagged.map((item) => `${item.transaction_id}:${item.tag_id}`));
  const newName = plain(draft.rename_merchant);

  const found: RulePreview["samples"] = [];
  for (const row of rows) {
    const subject = {
      accountId: row.account_id,
      amount: Number(row.amount),
      description: row.description,
      merchantName: row.own_merchant_name,
    };
    if (!ruleMatches(draft, subject)) continue;
    let state: PaymentState = "same";
    if (row.reviewed_at) {
      state = "yours";
    } else {
      const outcome = applyRules(rules, subject);
      const files = draft.set_category_id != null && outcome.ruleId === draft.id;
      if (draft.set_category_id != null && !files) state = "earlier";
      if (
        (files && row.category_id !== draft.set_category_id) ||
        (newName &&
          plain(outcome.merchantName) === newName &&
          plain(row.merchant_name) !== newName) ||
        draft.tag_ids.some((tag) => !hasTag.has(`${row.id}:${tag}`))
      ) {
        state = "change";
      }
    }
    preview.count += 1;
    if (row.id === transactionId) preview.payment = state;
    preview[state === "change" ? "changes" : state] += 1;
    found.push({
      id: row.id,
      date: row.timestamp.toISOString(),
      description: row.description,
      amount: row.amount,
      currency: row.currency,
      merchant_name: row.merchant_name,
      category_id: row.category_id,
      state,
    });
  }
  // The ones that change say the most, so they come first.
  preview.samples = [
    ...found.filter((item) => item.state === "change"),
    ...found.filter((item) => item.state !== "change"),
  ].slice(0, SAMPLES);
  if (transactionId != null && preview.payment == null) {
    preview.payment = rows.some((row) => row.id === transactionId) ? "missed" : null;
  }
  return preview;
}

export type RulesAtWork = {
  /** False for a payment the user sorted themselves, which rules leave alone. */
  applies: boolean;
  /** Rules that fit the payment, in the order they are tried. */
  rules: {
    id: number;
    /** The category comes from this one: the first that files it. */
    files: boolean;
    /** So does the name. */
    names: boolean;
  }[];
};

/** Which rules fit one payment, and which of them decide its category and name. */
export async function rulesAtWork(
  db: Database,
  userId: string,
  transactionId: number,
): Promise<RulesAtWork> {
  const [[row], rules] = await Promise.all([
    loadPayments(db, userId, transactionId),
    loadRules(db, userId, { enabledOnly: true }),
  ]);
  if (!row) throw new ServiceError(404, "Transaction not found");
  const subject = {
    accountId: row.account_id,
    amount: Number(row.amount),
    description: row.description,
    merchantName: row.own_merchant_name,
  };
  const applies = !row.reviewed_at;
  const outcome = applyRules(rules, subject);
  let named = false;
  return {
    applies,
    rules: rules
      .filter((item) => ruleMatches(item, subject))
      .map((item) => {
        const names = applies && !named && plain(item.rename_merchant) !== "";
        named ||= names;
        return { id: item.id, files: applies && outcome.ruleId === item.id, names };
      }),
  };
}

export type RuleOverview = {
  /** How many payments each way of choosing a category decided. Transfers are left out. */
  sources: Record<Exclude<CategorySource, "exception"> | "none", number>;
  /** Names that keep coming back without a category, each worth a rule. */
  suggestions: { text: string; direction: "spending" | "income"; count: number }[];
};

export async function rulesOverview(db: Database, userId: string): Promise<RuleOverview> {
  const [rows, rules, others] = await Promise.all([
    loadPayments(db, userId),
    loadRules(db, userId, { enabledOnly: true }),
    db
      .select({ id: category.id, name: category.name })
      .from(category)
      .where(eq(category.user_id, userId)),
  ]);
  const isOther = new Set(
    others.filter((item) => /^other\b/i.test(item.name)).map((item) => item.id),
  );
  const sources: RuleOverview["sources"] = {
    user: 0,
    rule: 0,
    history: 0,
    known: 0,
    ai: 0,
    none: 0,
  };
  const groups = new Map<string, RuleOverview["suggestions"][number]>();

  for (const row of rows) {
    if (row.kind === "transfer") continue;
    const isOpen = row.category_id == null || isOther.has(row.category_id);
    if (row.reviewed_at || row.category_source === "exception") sources.user += 1;
    else if (isOpen) sources.none += 1;
    // A bank's own category counts as looked up.
    else sources[row.category_source ?? "known"] += 1;

    if (row.reviewed_at || !isOpen || row.kind !== "standard") continue;
    const amount = Number(row.amount);
    const parsed = parseDescription(row.description, amount);
    // A payment request is from a person, and its text is their note.
    if (parsed.via) continue;
    const text = merchantText(parsed, amount);
    const name = row.own_merchant_name ?? (text && merchantNameFrom(text));
    if (!name || plain(name).length < 3) continue;
    const direction = amount < 0 ? "spending" : "income";
    const key = `${direction}:${plain(name)}`;
    const group = groups.get(key);
    if (group) group.count += 1;
    else groups.set(key, { text: name, direction, count: 1 });
  }

  const suggestions = [...groups.values()]
    .filter(
      (item) =>
        item.count >= 2 &&
        // Not when a rule already looks for this name and only waits for its category.
        !rules.some(
          (existing) => existing.payee_enabled && plain(existing.payee_value) === plain(item.text),
        ),
    )
    .toSorted((a, b) => b.count - a.count)
    .slice(0, SUGGESTIONS);
  return { sources, suggestions };
}

function loadPayments(db: Database, userId: string, id?: number) {
  return db
    .select({
      id: transaction.id,
      account_id: transaction.account_id,
      amount: transaction.amount,
      currency: transaction.currency,
      description: transaction.description,
      timestamp: transaction.timestamp,
      kind: transaction.kind,
      category_id: transaction.category_id,
      category_source: transaction.category_source,
      reviewed_at: transaction.reviewed_at,
      merchant_name: merchant.name,
      /** Without the name a rule gave it, which is what the rules look at. */
      own_merchant_name: sql<
        string | null
      >`case when ${transaction.merchant_by_rule} then ${before.name} else ${merchant.name} end`,
    })
    .from(transaction)
    .innerJoin(account, eq(transaction.account_id, account.id))
    .leftJoin(merchant, eq(transaction.merchant_id, merchant.id))
    .leftJoin(before, eq(transaction.merchant_before_rule, before.id))
    .where(and(eq(account.user_id, userId), id == null ? undefined : eq(transaction.id, id)))
    .orderBy(desc(transaction.timestamp), desc(transaction.id));
}

async function findRule(db: Database, userId: string, id: number): Promise<Rule> {
  const found = (await loadRules(db, userId)).find((item) => item.id === id);
  if (!found) throw new ServiceError(404, "Rule not found");
  return found;
}

async function saved(db: Database, userId: string, id: number): Promise<SavedRule> {
  const changed = await runRules(db, userId);
  return { ...(await findRule(db, userId, id)), changed };
}

async function setLinks(db: Database, id: number, accountIds: number[], tagIds: number[]) {
  await db.delete(ruleAccount).where(eq(ruleAccount.rule_id, id));
  await db.delete(ruleTag).where(eq(ruleTag.rule_id, id));
  if (accountIds.length) {
    await db
      .insert(ruleAccount)
      .values(accountIds.map((account_id) => ({ rule_id: id, account_id })));
  }
  if (tagIds.length) {
    await db.insert(ruleTag).values(tagIds.map((tag_id) => ({ rule_id: id, tag_id })));
  }
}

function numeric(value: Amount | undefined): string | null {
  if (value == null || String(value).trim() === "") return null;
  const number = Number(String(value).trim().replace(",", "."));
  if (!Number.isFinite(number) || number < 0) {
    throw new ServiceError(400, "An amount in a rule has to be a number, without a minus sign");
  }
  return String(number);
}

/** What is given, on top of what the rule already had. Parts that are switched off are emptied. */
function toFields(input: RuleInput, existing?: Rule): RuleFields {
  const pick = <K extends keyof RuleInput & keyof Rule>(key: K, fallback: Rule[K]): Rule[K] =>
    input[key] !== undefined ? (input[key] as Rule[K]) : existing ? existing[key] : fallback;
  const payee = pick("payee_enabled", false);
  const amount = pick("amount_enabled", false);
  const compare = amount ? pick("amount_compare", null) : null;
  const value = input.amount_value !== undefined ? input.amount_value : existing?.amount_value;
  const other =
    input.amount_value_max !== undefined ? input.amount_value_max : existing?.amount_value_max;
  return {
    payee_enabled: payee,
    payee_match: payee ? (pick("payee_match", null) ?? "contains") : null,
    payee_value: payee ? pick("payee_value", null)?.replace(/\s+/g, " ").trim() || null : null,
    amount_enabled: amount,
    amount_kind: amount ? (pick("amount_kind", null) ?? "any") : null,
    amount_compare: compare,
    amount_value: compare ? numeric(value) : null,
    amount_value_max: compare === "between" ? numeric(other) : null,
    set_category_id: pick("set_category_id", null),
    rename_merchant: pick("rename_merchant", null)?.replace(/\s+/g, " ").trim() || null,
    account_ids: [...new Set(input.account_ids ?? existing?.account_ids ?? [])],
    tag_ids: [...new Set(input.tag_ids ?? existing?.tag_ids ?? [])],
  };
}

async function check(db: Database, userId: string, fields: RuleFields): Promise<void> {
  if (fields.payee_enabled && !fields.payee_value) {
    throw new ServiceError(400, "Say which name or text the rule should look for");
  }
  if (fields.amount_compare && fields.amount_value == null) {
    throw new ServiceError(400, "Say which amount the rule should look for");
  }
  if (fields.amount_compare === "between" && fields.amount_value_max == null) {
    throw new ServiceError(400, "A rule for amounts in between needs both ends");
  }
  if (!hasCondition(fields)) {
    throw new ServiceError(400, "A rule needs something to look for");
  }
  if (!hasAction(fields)) {
    throw new ServiceError(400, "A rule needs something to do: a category, a name or a tag");
  }
  if (fields.set_category_id != null) {
    const found = await db.query.category.findFirst({
      where: { id: fields.set_category_id, user_id: userId },
      columns: { id: true },
    });
    if (!found) throw new ServiceError(404, "Category not found");
  }
  if (!(await validateTagIds(db, userId, fields.tag_ids))) {
    throw new ServiceError(404, "One or more tags were not found");
  }
  if (fields.account_ids.length) {
    const owned = await db
      .select({ id: account.id })
      .from(account)
      .where(and(eq(account.user_id, userId), inArray(account.id, fields.account_ids)));
    if (owned.length !== fields.account_ids.length) {
      throw new ServiceError(404, "Account not found");
    }
  }
}
