import siteLists from "./brand-sites.json";
import brandLists from "./brands.json";
import { findKnownMerchant } from "./known-merchants";
import { looksPersonal } from "./personal-name";

/*
 * Chains and well-known companies, with their category and website. The lists come from
 * scripts/categories/build.ts, so looking something up needs no request and nobody else sees it.
 */

/** Payment companies that put their own name in front of the shop's. */
const PROCESSOR =
  /^(?:sumup|ccv|zettle|izettle|adyen|mollie|stripe|paypal|sq|square|pay nl|buckaroo|multisafepay|worldline|cm com|cm|bck|tst|sp|lsp|nyx|nya|iz|pp|via)\s+(?=\S{3})/;
const ARTICLE = /^(?:de|het|the|le|la|les|el|il|der|die|das)\s+(?=\S{3})/;
/** The longest names have about this many words. */
const LONGEST = 5;

const COMPANY_FORM = /(?:\s(?:b ?v|n ?v|inc|ltd|llc|gmbh|ag|sa|plc))+$/;
const FOUNDATION = /^stichting\s+(?=\S{3})/;

const brands = byName(brandLists);
const sites = byName(siteLists);

function byName(lists: Record<string, string>): Map<string, string> {
  return new Map(
    Object.entries(lists).flatMap(([value, names]) =>
      names.split("|").map((name): [string, string] => [name, value]),
    ),
  );
}

/** "Café de Zwaan 12" is "cafe de zwaan". The list is written the same way. */
export function normalizeName(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\d]+/gu, " ")
    .replace(/(^|\s)\S*\d\S*(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Statements start with the name, so that is where it looks. */
export function brandCategory(text: string): string | null {
  const name = normalizeName(text.replace(/_/g, " ")).replace(PROCESSOR, "");
  return find(brands, name) ?? find(brands, name.replace(ARTICLE, ""));
}

/** The website a company's logo comes from, such as "kpn.com". */
export function brandSite(text: string): string | null {
  const name = normalizeName(text.replace(/_/g, " "))
    .replace(PROCESSOR, "")
    .replace(FOUNDATION, "")
    .replace(COMPANY_FORM, "");
  const exact = sites.get(name);
  // "Simon Smith" is not the shop called Simon.
  if (exact || looksPersonal(text, null)) return exact ?? null;
  return (
    findKnownMerchant(text)?.domain ?? find(sites, name) ?? find(sites, name.replace(ARTICLE, ""))
  );
}

function find(list: Map<string, string>, name: string): string | null {
  const exact = list.get(name);
  if (exact) return exact;
  const words = name.split(" ");
  for (let length = Math.min(LONGEST, words.length - 1); length >= 1; length--) {
    const start = words.slice(0, length).join(" ");
    // One short word, such as "tier" or "max", is too often just a word.
    if (length === 1 && start.length < 5) break;
    const found = list.get(start);
    if (found) return found;
  }
  return null;
}
