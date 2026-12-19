const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/** The merchants a few letters may mean: names that start with them first, then words that do. */
export function matchMerchants<T extends { name: string }>(
  merchants: readonly T[],
  text: string,
  limit = 5,
): T[] {
  const typed = plain(text);
  if (!typed) return [];
  const rank = (name: string) =>
    name === typed ? 0 : name.startsWith(typed) ? 1 : name.includes(` ${typed}`) ? 2 : 3;
  return merchants
    .map((merchant) => ({ merchant, rank: rank(plain(merchant.name)) }))
    .filter((item) => item.rank < 3)
    .toSorted((a, b) => a.rank - b.rank || a.merchant.name.localeCompare(b.merchant.name))
    .slice(0, limit)
    .map((item) => item.merchant);
}
