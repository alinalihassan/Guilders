import brandLists from "./brands.json";

/*
 * Chains and well-known companies, by category. The list comes from scripts/categories/build.ts,
 * so looking something up needs no request and nobody else sees it.
 */

/** Payment companies that put their own name in front of the shop's. */
const PROCESSOR =
  /^(?:sumup|ccv|zettle|izettle|adyen|mollie|stripe|paypal|sq|square|pay nl|buckaroo|multisafepay|worldline|cm com|cm|bck|tst|sp|lsp|nyx|nya|iz|pp|via)\s+(?=\S{3})/;
const ARTICLE = /^(?:de|het|the|le|la|les|el|il|der|die|das)\s+(?=\S{3})/;
/** The longest names have about this many words. */
const LONGEST = 5;

const brands = new Map<string, string>();
for (const [category, names] of Object.entries(brandLists)) {
  for (const name of names.split("|")) brands.set(name, category);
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
  return find(name) ?? find(name.replace(ARTICLE, ""));
}

function find(name: string): string | null {
  const exact = brands.get(name);
  if (exact) return exact;
  const words = name.split(" ");
  for (let length = Math.min(LONGEST, words.length - 1); length >= 1; length--) {
    const start = words.slice(0, length).join(" ");
    // One short word, such as "tier" or "max", is too often just a word.
    if (length === 1 && start.length < 5) break;
    const category = brands.get(start);
    if (category) return category;
  }
  return null;
}
