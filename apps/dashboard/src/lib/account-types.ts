export type AccountSubtype =
  | "depository"
  | "brokerage"
  | "crypto"
  | "property"
  | "vehicle"
  | "creditcard"
  | "loan"
  | "stock";

export const accountSubtypes = [
  "depository",
  "brokerage",
  "crypto",
  "property",
  "vehicle",
  "creditcard",
  "loan",
  "stock",
] as const satisfies readonly AccountSubtype[];

export const accountSubtypeLabels: Record<AccountSubtype, string> = {
  depository: "Bank account",
  brokerage: "Investments",
  crypto: "Crypto",
  property: "Property",
  vehicle: "Vehicle",
  creditcard: "Credit card",
  loan: "Loan",
  stock: "Stock or fund",
};

const colorMap: Record<AccountSubtype, string> = {
  depository: "#3e84f7",
  brokerage: "#82d0fa",
  crypto: "#83d1ce",
  property: "#b263ea",
  vehicle: "#5f5fde",
  creditcard: "#FF9F45",
  loan: "#eb4b63",
  stock: "#83d1ce",
};

export function getCategoryColor(categoryName: AccountSubtype): string {
  return colorMap[categoryName] || "#808080";
}

export function getCategoryDisplayName(categoryName: AccountSubtype): string {
  return accountSubtypeLabels[categoryName] || categoryName;
}

/** Where an account comes from, or what it is when its bank would only repeat its name. */
export function accountSource(account: {
  name: string;
  subtype: string;
  institutionConnection?: { institution?: { name: string } | null } | null;
}): string {
  const institution = account.institutionConnection?.institution?.name;
  return institution && institution.toLowerCase() !== account.name.trim().toLowerCase()
    ? institution
    : accountSubtypeLabels[account.subtype as AccountSubtype];
}

/** House prices are only known for the Netherlands. Without a country, euros are enough to offer them. */
export function canFollowHousePrices(user?: {
  country?: string | null;
  currency: string;
}): boolean {
  return user?.country ? user.country === "NL" : user?.currency === "EUR";
}

/** The public address behind an account that follows a crypto wallet. */
export function walletAddress(account: { provider_account_id: string | null }): string | null {
  const reference = account.provider_account_id;
  return reference?.startsWith("wallet:") ? reference.slice(reference.lastIndexOf(":") + 1) : null;
}
