import type { Account, Rate } from "@guilders/api/types";

import type { AccountSubtype } from "./account-types";
import { convertToUserCurrency } from "./utils/financial";

export type AccountGroupKey = "cash" | "investments" | "property" | "debts";

export const ACCOUNT_GROUPS: { key: AccountGroupKey; label: string; subtypes: AccountSubtype[] }[] =
  [
    { key: "cash", label: "Cash", subtypes: ["depository"] },
    { key: "investments", label: "Investments", subtypes: ["brokerage", "crypto", "stock"] },
    { key: "property", label: "Property", subtypes: ["property", "vehicle"] },
    { key: "debts", label: "Debts", subtypes: ["creditcard", "loan"] },
  ];

export type AccountGroup = {
  key: AccountGroupKey;
  label: string;
  accounts: Account[];
  total: number;
};

/** Top-level accounts by purpose, largest first. Holdings stay inside their brokerage account. */
export function groupAccounts(
  accounts: Account[] | undefined,
  rates: Rate[] | undefined,
  currency: string,
): AccountGroup[] {
  const valueOf = (account: Account) =>
    convertToUserCurrency(account.value, account.currency, rates, currency);
  const topLevel = (accounts ?? []).filter((account) => account.parent == null);

  return ACCOUNT_GROUPS.map(({ key, label, subtypes }) => {
    const members = topLevel
      .filter((account) => subtypes.includes(account.subtype as AccountSubtype))
      .toSorted((a, b) => Math.abs(valueOf(b)) - Math.abs(valueOf(a)));
    return {
      key,
      label,
      accounts: members,
      total: members.reduce((sum, account) => sum + valueOf(account), 0),
    };
  }).filter((group) => group.accounts.length > 0);
}
