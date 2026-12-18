import type { TransactionKind } from "../../db/schema/transactions";
import { type ParsedDescription, parseDescription } from "./parse-description";

const OWN_TRANSFER =
  /\b(sent from revolut|interne overboeking|internal transfer|own account|eigen rekening|spaarrekening|savings account|from your .+ account)\b/i;

/** Money moved into or out of an investment account is still yours; it isn't spending. */
const INVESTMENT_PLATFORM =
  /\b(trading ?212|t212|\w*LUSK \d{8,}|degiro|interactive brokers|scalable capital|trade republic|etoro|bitvavo|coinbase|kraken|binance|meesman|brand new day)\b/i;

const REFUND_WORDS = /\b(refund|retour|terugbetaling|reversal|chargeback|won back|cash ?back)\b/i;
export const SALARY = /\b(wage|salary|payroll|loon|salaris)\b/i;

/** What savings and investments pay out. It is income, even from a company you also buy from. */
export const INVESTMENT_INCOME =
  /^(dividend|interest|creditrente|rente)\b|\b(spaarrente|credit interest|interest (earned|paid))\b/i;

export type ClassifyInput = {
  description: string;
  amount: number;
  merchantName: string | null;
  categoryName: string | null;
  /** The account owner's name, used to spot transfers to yourself. */
  ownerName: string | null;
  /** The merchant mostly takes money from this user, so money coming back is a refund. */
  merchantIsUsuallyExpense: boolean;
};

export function classifyKind(input: ClassifyInput): {
  kind: TransactionKind;
  parsed: ParsedDescription;
} {
  const parsed = parseDescription(input.description, input.amount);
  const kind = resolveKind(input, parsed);
  return { kind, parsed };
}

function resolveKind(input: ClassifyInput, parsed: ParsedDescription): TransactionKind {
  if (SALARY.test(input.description)) return "standard";
  if (input.amount > 0 && INVESTMENT_INCOME.test(input.description)) return "standard";
  if (parsed.via === "refund" || parsed.via === "reimbursement") return "refund";
  if (parsed.via === "request") return "standard";

  if (OWN_TRANSFER.test(input.description)) return "transfer";
  if (INVESTMENT_PLATFORM.test(`${input.merchantName ?? ""} ${input.description}`)) {
    return "transfer";
  }
  if (isSameName(parsed.text, input.ownerName)) return "transfer";

  if (input.amount > 0) {
    if (REFUND_WORDS.test(input.description)) return "refund";
    if (input.merchantIsUsuallyExpense) return "refund";
  }
  if (input.categoryName === "Transfers") return "transfer";
  return "standard";
}

/** "Jane-Ann" matches "Jane Ann Smith", but a lone shared surname doesn't. */
export function isSameName(text: string, ownerName: string | null): boolean {
  const words = nameWords(text);
  const owner = new Set(nameWords(ownerName ?? ""));
  return words.length >= 2 && owner.size >= 2 && words.every((word) => owner.has(word));
}

function nameWords(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
}

export type PairCandidate = {
  id: number;
  accountId: number;
  amount: number;
  currency: string;
  description: string;
  time: number;
};

const PAIR_WINDOW_MS = 4 * 24 * 60 * 60 * 1000;

/**
 * Finds money that left one account and arrived in another, plus payments that were cancelled
 * out in the same account. Each transaction is used once, closest dates first.
 */
export function findTransferPairs(rows: PairCandidate[]): [number, number][] {
  const incoming = new Map<string, PairCandidate[]>();
  for (const row of rows) {
    if (row.amount < 1) continue;
    const key = pairKey(row);
    const list = incoming.get(key);
    if (list) list.push(row);
    else incoming.set(key, [row]);
  }

  const options: { out: number; in: number; gap: number }[] = [];
  for (const row of rows) {
    if (row.amount > -1) continue;
    for (const other of incoming.get(pairKey(row)) ?? []) {
      const gap = Math.abs(row.time - other.time);
      if (gap > PAIR_WINDOW_MS) continue;
      if (row.accountId === other.accountId && row.description !== other.description) continue;
      options.push({ out: row.id, in: other.id, gap });
    }
  }

  const used = new Set<number>();
  const pairs: [number, number][] = [];
  for (const option of options.toSorted((a, b) => a.gap - b.gap)) {
    if (used.has(option.out) || used.has(option.in)) continue;
    used.add(option.out).add(option.in);
    pairs.push([option.out, option.in]);
  }
  return pairs;
}

function pairKey(row: PairCandidate): string {
  return `${row.currency}:${Math.abs(row.amount).toFixed(2)}`;
}
