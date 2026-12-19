import type { Rule, RuleInsert } from "@guilders/api/types";

type Compare = NonNullable<Rule["amount_compare"]>;
type Direction = NonNullable<Rule["amount_kind"]>;

/** A rule while it is being written. Parts are shown once they are switched on. */
export type RuleDraft = {
  text: string;
  match: "contains" | "exact";
  hasAmount: boolean;
  direction: Direction;
  compare: Compare | "none";
  amount: string;
  amountMax: string;
  hasAccounts: boolean;
  accountIds: number[];
  categoryId: number | undefined;
  hasRename: boolean;
  rename: string;
  hasTags: boolean;
  tagIds: number[];
};

export const EMPTY_DRAFT: RuleDraft = {
  text: "",
  match: "contains",
  hasAmount: false,
  direction: "any",
  compare: "none",
  amount: "",
  amountMax: "",
  hasAccounts: false,
  accountIds: [],
  categoryId: undefined,
  hasRename: false,
  rename: "",
  hasTags: false,
  tagIds: [],
};

export function draftFromRule(rule: Rule): RuleDraft {
  return {
    text: rule.payee_enabled ? (rule.payee_value ?? "") : "",
    match: rule.payee_match ?? "contains",
    hasAmount: rule.amount_enabled,
    direction: rule.amount_kind ?? "any",
    compare: rule.amount_compare ?? "none",
    amount: rule.amount_value != null ? String(Number(rule.amount_value)) : "",
    amountMax: rule.amount_value_max != null ? String(Number(rule.amount_value_max)) : "",
    hasAccounts: rule.account_ids.length > 0,
    accountIds: rule.account_ids,
    categoryId: rule.set_category_id ?? undefined,
    hasRename: !!rule.rename_merchant,
    rename: rule.rename_merchant ?? "",
    hasTags: rule.tag_ids.length > 0,
    tagIds: rule.tag_ids,
  };
}

/** Always every part, so that saving also empties what was switched off. */
export function payloadFromDraft(draft: RuleDraft): Required<Omit<RuleInsert, "enabled">> {
  const text = draft.text.trim();
  const compare = draft.hasAmount && draft.compare !== "none" ? draft.compare : null;
  return {
    payee_enabled: text !== "",
    payee_match: text ? draft.match : null,
    payee_value: text || null,
    amount_enabled: draft.hasAmount && (draft.direction !== "any" || compare != null),
    amount_kind: draft.hasAmount ? draft.direction : null,
    amount_compare: compare,
    amount_value: compare ? draft.amount.trim() || null : null,
    amount_value_max: compare === "between" ? draft.amountMax.trim() || null : null,
    account_ids: draft.hasAccounts ? draft.accountIds : [],
    set_category_id: draft.categoryId ?? null,
    rename_merchant: draft.hasRename ? draft.rename.trim() || null : null,
    tag_ids: draft.hasTags ? draft.tagIds : [],
  };
}

const isAmount = (value: string) => /^\d+([.,]\d+)?$/.test(value.trim());

/** Whether the amounts the rule compares with are there. */
export function hasAmounts(draft: RuleDraft): boolean {
  const { amount_compare: compare } = payloadFromDraft(draft);
  if (!compare) return true;
  return isAmount(draft.amount) && (compare !== "between" || isAmount(draft.amountMax));
}

/** What still has to be filled in before the rule can be saved, in words for the user. */
export function missingFromDraft(draft: RuleDraft): string | null {
  const payload = payloadFromDraft(draft);
  if (!hasAmounts(draft)) {
    return payload.amount_compare === "between" ? "Fill in both amounts." : "Fill in the amount.";
  }
  if (!payload.payee_enabled && !payload.amount_enabled && !payload.account_ids.length) {
    return "Say what the rule should look for.";
  }
  if (!payload.set_category_id && !payload.rename_merchant && !payload.tag_ids.length) {
    return "Choose what should happen: a category, a new name or a tag.";
  }
  return null;
}

const COMPARE_WORDS: Record<Compare, string> = {
  gt: "over",
  lt: "under",
  eq: "exactly",
  between: "between",
};

/** What a rule looks for, as the pieces of one sentence. */
export function conditionParts(
  rule: Pick<
    Rule,
    | "payee_enabled"
    | "payee_match"
    | "payee_value"
    | "amount_enabled"
    | "amount_kind"
    | "amount_compare"
    | "amount_value"
    | "amount_value_max"
    | "account_ids"
  >,
  options: { money: (value: number) => string; accountName: (id: number) => string | undefined },
): string[] {
  const parts: string[] = [];
  if (rule.payee_enabled && rule.payee_value) {
    parts.push(`${rule.payee_match === "exact" ? "is" : "contains"} “${rule.payee_value}”`);
  }
  if (rule.amount_enabled) {
    const what =
      rule.amount_kind === "spending"
        ? "money out"
        : rule.amount_kind === "income"
          ? "money in"
          : "any amount";
    const size =
      rule.amount_compare && rule.amount_value != null
        ? rule.amount_compare === "between"
          ? ` between ${options.money(Number(rule.amount_value))} and ${options.money(Number(rule.amount_value_max))}`
          : ` ${rule.amount_compare === "eq" ? "of exactly" : COMPARE_WORDS[rule.amount_compare]} ${options.money(Number(rule.amount_value))}`
        : "";
    if (rule.amount_kind !== "any" || size) parts.push(`${what}${size}`);
  }
  if (rule.account_ids.length) {
    const names = rule.account_ids.map(options.accountName).filter(Boolean);
    parts.push(names.length ? `in ${names.join(" or ")}` : "in a chosen account");
  }
  return parts;
}

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Texts of a payment that are worth looking for: its merchant, the words the bank's line opens
 * with (before any number, which is usually what differs between payments) and the whole line
 * when it is short.
 */
export function textChoices(payment: { description: string; merchantName?: string | null }) {
  const description = tidy(payment.description);
  const opening = tidy((description.split(/\d/)[0] ?? "").replace(/[\s\p{P}\p{S}]+$/u, ""));
  const choices: string[] = [];
  for (const text of [
    tidy(payment.merchantName ?? ""),
    opening.length >= 4 ? opening : "",
    description.length <= 40 ? description : "",
  ]) {
    if (text && !choices.some((choice) => same(choice, text))) choices.push(text);
  }
  return choices;
}

/**
 * A rule for payments like this one, ready to be changed before it is saved. The amount and the
 * account are filled in but left out, so that switching them on starts from this payment.
 */
export function draftFromTransaction(transaction: {
  amount: string | number;
  description: string;
  /** The name it has by itself, which is the one rules look at. */
  merchantName?: string | null;
  categoryId?: number | null;
  accountId?: number;
  tagIds?: number[];
}): RuleDraft {
  const amount = Number(transaction.amount);
  const tagIds = transaction.tagIds ?? [];
  return {
    ...EMPTY_DRAFT,
    text: textChoices(transaction)[0] ?? "",
    hasAmount: true,
    direction: amount < 0 ? "spending" : "income",
    amount: Number.isFinite(amount) && amount !== 0 ? String(Math.abs(amount)) : "",
    accountIds: transaction.accountId == null ? [] : [transaction.accountId],
    categoryId: transaction.categoryId ?? undefined,
    hasTags: tagIds.length > 0,
    tagIds,
  };
}
