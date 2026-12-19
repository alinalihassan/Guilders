import { findKnownMerchant } from "./known-merchants";
import { looksPersonal } from "./personal-name";

/** "Acme B.V." and "Acme Sarl et Cie, S.C.A." are both just Acme to the person who paid them. */
const COMPANY_FORM =
  /[\s,]+(?:b\.?\s?v|n\.?\s?v|inc|llc|ltd|limited|gmbh|s\.?r\.?l|s\.?a|sarl|s\.?a\.?s|s\.?c\.?a|plc|ag|et cie)\.?$/i;
/** A company that only passed the payment on. */
const PASSED_ON = /\s+via\s+\S.*$/i;
/** Reference and shop numbers: "0504", "Nn001614", "Lc1420d841". "650" and "2spice" stay. */
const REFERENCE = /(^|\s)(?=\S*\d\S*\d\S*\d)(?:\d{4,}|(?=\S*\p{L})[\p{L}\d]{5,})(?=\s|$)/gu;
/** Terminals and web shops that put their own name in front: "Nyx*Vending", "Zettle_*Uptown". */
const TERMINAL =
  /^(?:pay(?:\.nl)?|zettle_?|nyx|mol|sq|sp|mpy|opn|wl|cm\.?|tst|int|bng|eb|tm|lemsqzy|paddle\.net)\s*\*\s*(?=\S{3})|^(?:pp_|sp\s)(?=\S{3})/i;
const RESELLER = /^google\s*(?:\*\s*|(?=youtube))/i;
/** What is left of "PayPal (Europe) Sarl et Cie SCA" once PayPal is taken for a terminal. */
const PAYPAL = /^(?:paypal\s*)?\(europe\)/i;
const END = /[\s,:;/-]+$|(?<!\.\p{L})[\s.]+$/u;

/**
 * The name people know a shop by, from the one a bank made up: ".Uber.Com" and "Uber *Trip" are
 * Uber, "Github, Inc." is GitHub. Doing it twice changes nothing more.
 */
export function tidyMerchantName(raw: string): string {
  if (PAYPAL.test(raw)) return "PayPal";
  const start = raw
    .replace(/^[^\p{L}\p{N}(]+/u, "")
    .replace(TERMINAL, "")
    .replace(/^google\s*\*\s*(?=google)/i, "")
    .trim();
  const known = knownAtStart(start) ?? knownAtStart(start.replace(RESELLER, ""));
  if (known) return known;

  let name = start
    .replace(PASSED_ON, "")
    .replace(/\s*\*+\s*/g, " ")
    .replace(REFERENCE, "$1")
    // Title case made "McDonald'S" out of "McDonald's".
    .replace(/(?<=\p{L})(['’])S\b/gu, "$1s")
    .replace(/\s+/g, " ")
    .replace(END, "")
    .trim();
  for (let next = name.replace(COMPANY_FORM, ""); next !== name;) {
    // The form is all that says "Kevin Baker BV" is a company.
    if (!isName(next) || (looksPersonal(next, null) && !looksPersonal(name, null))) break;
    name = next.replace(END, "").trim();
    next = name.replace(COMPANY_FORM, "");
  }
  return isName(name) ? name : raw.trim();
}

/** Only when it opens with the shop: "Parking at Shell" is a car park. */
function knownAtStart(name: string): string | null {
  const known = findKnownMerchant(name);
  return known && name.search(known.match) === 0 ? known.name : null;
}

function isName(name: string): boolean {
  return name.replace(/[^\p{L}\d]/gu, "").length >= 2;
}
