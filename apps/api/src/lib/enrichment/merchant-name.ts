import type { ParsedDescription } from "./parse-description";
import { looksPersonal } from "./personal-name";
import { tidyMerchantName } from "./tidy-name";

/** Words that describe the payment, not who it was with. */
const PAYMENT_WORDS =
  /\b(sepa|ideal|incasso|betaalautomaat|bea|pos|card payment|kaartbetaling|via|payment to|payment from|salaris|salary|wages?|payroll|loon|huur|factuur|invoice|retour|refund|terugbetaling)\b/gi;
const WEB = /\b(https?:\/\/|www\.)/gi;

/**
 * A name for whoever is behind a bank description, without shop numbers and references, so
 * "PRIMERA 3312" and "Primera 8841" are the same shop. Short capitals, such as HEMA, stay.
 * Null when the text reads like a note instead of a name.
 */
export function merchantNameFrom(text: string): string | null {
  const name = text
    .replace(WEB, "")
    .replace(/\*+/g, " ")
    .replace(PAYMENT_WORDS, " ")
    // Shop numbers, order numbers and references: any word that holds two or more digits.
    .replace(/(^|\s)[^\s]*\d[^\s]*\d[^\s]*(?=\s|$)/g, " ")
    .replace(/(^|\s)[#*/:,.-]+(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,.:-]+|[\s,.:-]+$/g, "");
  const letters = name.replace(/[^\p{L}]/gu, "");
  if (letters.length < 3 || name.length > 60 || name.split(" ").length > 6) return null;
  return tidyMerchantName(isShouting(name) ? titleCase(name) : name);
}

function isShouting(name: string): boolean {
  return name.length > 4 && name === name.toUpperCase();
}

function titleCase(name: string): string {
  return name.toLowerCase().replace(/(^|[\s&-])(\p{L})/gu, (match) => match.toUpperCase());
}

/**
 * The part of a description that can hold a shop's name. Banks put the sender of incoming money
 * first and their message after it, and a friend who pays you back isn't a shop.
 */
export function merchantText({ text, via }: ParsedDescription, amount: number): string | null {
  if (via === "reimbursement" || via === "request") return null;
  if (amount < 0 || via === "refund") return text;
  const sender = text.split(", ")[0]!;
  return looksPersonal(sender, null) ? null : sender;
}

/** Earlier versions saved all the text that came with incoming money as the name of a shop. */
export function isCopiedText(merchantName: string, description: string): boolean {
  return (
    /^refund:|, /i.test(merchantName) &&
    merchantName.toLowerCase() === description.replace(/\s+/g, " ").trim().toLowerCase()
  );
}
