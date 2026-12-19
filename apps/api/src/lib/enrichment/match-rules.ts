import { asc } from "drizzle-orm";

import type { Rule as RuleRow } from "../../db/schema/rules";
import type { Database } from "../db";

export type Rule = RuleRow & { account_ids: number[]; tag_ids: number[] };

/** The parts of a rule that say what it looks for and what it does. */
export type RuleFields = Pick<
  Rule,
  | "payee_enabled"
  | "payee_match"
  | "payee_value"
  | "amount_enabled"
  | "amount_kind"
  | "amount_compare"
  | "amount_value"
  | "amount_value_max"
  | "set_category_id"
  | "rename_merchant"
  | "account_ids"
  | "tag_ids"
>;

export type RuleSubject = {
  accountId: number;
  amount: number;
  description: string;
  merchantName: string | null;
};

export type RuleOutcome = {
  categoryId: number | null;
  /** The rule that chose the category. */
  ruleId: number | null;
  merchantName: string | null;
  tagIds: number[];
};

/** In the order they are tried. */
export async function loadRules(
  db: Database,
  userId: string,
  options: { enabledOnly?: boolean } = {},
): Promise<Rule[]> {
  const rows = await db.query.rule.findMany({
    where: { user_id: userId, ...(options.enabledOnly && { enabled: true }) },
    orderBy: (r) => [asc(r.position), asc(r.id)],
    with: { ruleAccounts: true, ruleTags: true },
  });
  return rows.map(({ ruleAccounts, ruleTags, ...rest }) => ({
    ...rest,
    account_ids: ruleAccounts.map((item) => item.account_id),
    tag_ids: ruleTags.map((item) => item.tag_id),
  }));
}

/** Capitals, accents and extra spaces make no difference to a rule. */
export function plain(text: string | null | undefined): string {
  return (text ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function hasCondition(rule: RuleFields): boolean {
  return (
    (rule.payee_enabled && plain(rule.payee_value) !== "") ||
    (rule.amount_enabled &&
      ((rule.amount_kind != null && rule.amount_kind !== "any") || rule.amount_compare != null)) ||
    rule.account_ids.length > 0
  );
}

export function hasAction(rule: RuleFields): boolean {
  return (
    rule.set_category_id != null || plain(rule.rename_merchant) !== "" || rule.tag_ids.length > 0
  );
}

export function ruleMatches(rule: RuleFields, subject: RuleSubject): boolean {
  if (!hasCondition(rule) || !Number.isFinite(subject.amount)) return false;

  if (rule.payee_enabled) {
    const value = plain(rule.payee_value);
    if (!value) return false;
    const name = plain(subject.merchantName);
    const description = plain(subject.description);
    const found =
      rule.payee_match === "exact"
        ? name === value || description === value
        : name.includes(value) || description.includes(value);
    if (!found) return false;
  }

  if (rule.amount_enabled) {
    if (rule.amount_kind === "spending" && !(subject.amount < 0)) return false;
    if (rule.amount_kind === "income" && !(subject.amount > 0)) return false;
    if (rule.amount_compare) {
      const size = Math.abs(subject.amount);
      const value = Number(rule.amount_value);
      if (rule.amount_value == null || !Number.isFinite(value)) return false;
      if (rule.amount_compare === "lt" && !(size < value)) return false;
      if (rule.amount_compare === "gt" && !(size > value)) return false;
      if (rule.amount_compare === "eq" && Math.abs(size - value) >= 0.005) return false;
      if (rule.amount_compare === "between") {
        const other = Number(rule.amount_value_max);
        if (rule.amount_value_max == null || !Number.isFinite(other)) return false;
        if (size < Math.min(value, other) || size > Math.max(value, other)) return false;
      }
    }
  }

  return rule.account_ids.length === 0 || rule.account_ids.includes(subject.accountId);
}

/**
 * What the rules make of one payment. The first rule with a category chooses it and the first
 * with a name chooses that; the tags of every rule that matches add up.
 *
 * The merchant is the one the payment has by itself, not a name an earlier run of the rules gave
 * it, so the answer is the same every time.
 */
export function applyRules(
  rules: (RuleFields & { id: number })[],
  subject: RuleSubject,
  isCategory: (id: number) => boolean = () => true,
): RuleOutcome {
  const outcome: RuleOutcome = { categoryId: null, ruleId: null, merchantName: null, tagIds: [] };
  for (const rule of rules) {
    if (!ruleMatches(rule, subject)) continue;
    if (
      outcome.categoryId == null &&
      rule.set_category_id != null &&
      isCategory(rule.set_category_id)
    ) {
      outcome.categoryId = rule.set_category_id;
      outcome.ruleId = rule.id;
    }
    const name = rule.rename_merchant?.replace(/\s+/g, " ").trim();
    if (!outcome.merchantName && name) outcome.merchantName = name;
    for (const id of rule.tag_ids) {
      if (!outcome.tagIds.includes(id)) outcome.tagIds.push(id);
    }
  }
  return outcome;
}
