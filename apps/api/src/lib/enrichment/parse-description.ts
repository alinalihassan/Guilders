export type ParsedDescription = {
  /** What the payment was for, without bank references, IBANs and exchange-rate lines. */
  text: string;
  /** The person or company on the other side, when the bank puts it in the description. */
  counterparty: string | null;
  /** How the money moved, when the wording makes that certain. */
  via: "refund" | "reimbursement" | "request" | null;
};

const IBAN = "[A-Z]{2}\\d{2}[A-Z0-9]{10,30}";
const UUID = /\s*\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{0,12}\b/gi;
const EXCHANGE_LINE = /^[\d.,]+ [A-Z]{3}, 1 [A-Z]{3} = /;
const REFUND_PREFIX = /^refund(?:\s*:|\s+from)\s*/i;
/** Congratulations, you won back 1% of your € 18,50 payment at Corner Shop, simply by using … */
const CASHBACK = /\bwon back [\d.,]+% of your .+? payment at (.+?),? simply by using\b/i;
/** iDEAL bunq.me "RENT MAY" 00aa… NL00BANK0123456789 J Doe */
const PAYMENT_LINK = new RegExp(`^iDEAL bunq\\.me "([^"]*)"?\\s*(.*)$`, "i");
/** "RENT MAY", paid with bunq.me by J Doe. The note is optional. */
const PAID_WITH_LINK = /^(?:"(.*)", )?paid with bunq\.me(?: by (.+))?/i;
/** Tikkie ID 0012, Burgers, Van J Doe, NL00BANK0123456789 */
const TIKKIE = /^Tikkie ID \d+,\s*(.*?)\s*,\s*Van (.+?)(?:,\s*[A-Z]{2}\d{2}[A-Z0-9]+)?$/i;
/** NL00BANK0123456789 0000000000000000 Corner Shop NL00BANK0123456789 */
const PAYMENT_REQUEST = new RegExp(`^(${IBAN})\\s+\\d+\\s+(.+?)\\s+\\1$`);
/** J Doe via Tikkie, 000000000012 0000000000000034 Burgers NL00BANK0123456789 */
const VIA_TIKKIE = new RegExp(`^(.+?) via Tikkie,\\s*(?:\\d{6,}\\s+)+(.*?)\\s*${IBAN}$`, "i");
/** The name in "J Doe via ING Betaalverzoek", which some banks put before the rest. */
const ASKED_BY = /^(.+?) via /i;
/** What Revolut fills in when the sender writes nothing. */
const SENT_FROM = /,? (?:sent from|trimis prin|verzonden via) revolut\b/i;
const CARD_LOCATION = /\s+(?:\S+)?,\s*[A-Z]{2}$/;

export function parseDescription(description: string, amount: number): ParsedDescription {
  const raw = description
    .split("\n")
    // The rate can share its line with the end of a payment link's note.
    .map((line) =>
      EXCHANGE_LINE.test(line.trim()) ? (line.match(/", paid with .*/)?.[0] ?? "") : line,
    )
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  const known = parseKnownForm(raw, amount);
  if (known) return known;

  // Enable Banking names the other side first: "J Doe, Refund: Corner Shop".
  const comma = raw.indexOf(", ");
  if (comma > 0) {
    const name = raw.slice(0, comma);
    const rest = parseKnownForm(raw.slice(comma + 2), amount);
    if (rest) return { ...rest, counterparty: rest.counterparty ?? tidyName(askedBy(name)) };
  }
  return { text: tidy(raw), counterparty: null, via: null };
}

function askedBy(name: string): string | undefined {
  return name.match(ASKED_BY)?.[1];
}

function parseKnownForm(raw: string, amount: number): ParsedDescription | null {
  const link = raw.match(PAYMENT_LINK);
  if (link && amount > 0) {
    const rest = link[2]!.replace(UUID, "").replace(new RegExp(`^\\s*${IBAN}\\s*`), "");
    return { text: tidy(link[1]!), counterparty: tidyName(rest), via: "reimbursement" };
  }

  const paid = raw.match(PAID_WITH_LINK);
  if (paid && amount > 0) {
    return { text: tidy(paid[1] ?? ""), counterparty: tidyName(paid[2]), via: "reimbursement" };
  }

  const tikkie = raw.match(TIKKIE);
  if (tikkie) {
    return {
      text: tidy(tikkie[1]!),
      counterparty: tidyName(tikkie[2]),
      via: amount > 0 ? "reimbursement" : "request",
    };
  }

  const viaTikkie = raw.match(VIA_TIKKIE);
  if (viaTikkie && amount < 0) {
    return { text: tidy(viaTikkie[2]!), counterparty: tidyName(viaTikkie[1]), via: "request" };
  }

  const request = raw.match(PAYMENT_REQUEST);
  if (request && amount < 0) {
    return { text: tidy(request[2]!), counterparty: null, via: "request" };
  }

  const cashback = raw.match(CASHBACK);
  if (cashback && amount > 0) {
    return { text: tidy(cashback[1]!), counterparty: null, via: "refund" };
  }

  if (REFUND_PREFIX.test(raw) && amount > 0) {
    return { text: tidy(raw.replace(REFUND_PREFIX, "")), counterparty: null, via: "refund" };
  }
  return null;
}

function tidy(value: string): string {
  const cleaned = value
    .replace(UUID, "")
    .replace(/\bPENDING\b/g, "")
    .replace(SENT_FROM, "")
    // Invoice numbers and bank references say nothing about the payment.
    .replace(/^[0-9a-f]{16,}\s+/i, "")
    .replace(/^\d{8,}\s+(?=\D)/, "")
    .replace(/^\d{9}\s*\/\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
  const withoutCity = cleaned.replace(CARD_LOCATION, "").trim();
  return withoutCity || cleaned || value.trim();
}

function tidyName(value: string | null | undefined): string | null {
  const name = value
    ?.replace(/\b(Mw|Hr|Dhr|Mevr)\b\.?/g, "")
    .replace(/["'.]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return name || null;
}
