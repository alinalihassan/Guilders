import type { Account, Category } from "@guilders/api/types";

import { AccountIcon, CategoryIcon } from "@/components/logos";
import { accountSource } from "@/lib/account-types";
import { pick, type PickerOption } from "@/lib/picker";
import { buildCategoryTree, flattenCategoryTree } from "@/lib/utils/category-tree";

/** Categories as a list, each under the one it belongs to. */
export function categoryOptions(categories: Category[] | undefined): PickerOption<number>[] {
  return flattenCategoryTree(buildCategoryTree(categories ?? []), { withDepth: true }).map(
    (category) => ({
      value: category.id,
      label: category.name,
      depth: category.depth,
      leading: <CategoryIcon category={category} size={30} />,
    }),
  );
}

export function pickCategory({
  categories,
  value,
  none,
  onSelect,
}: {
  categories: Category[] | undefined;
  value?: number | null;
  /** A first choice that stands for no category at all. */
  none?: string;
  onSelect: (id: number | null) => void;
}) {
  const options: PickerOption<number | null>[] = categoryOptions(categories);
  if (none) options.unshift({ value: null, label: none });
  pick<number | null>({ title: "Category", options, value, searchable: true, onSelect });
}

/** Accounts that hold money themselves, not the holdings inside a brokerage account. */
export function accountOptions(accounts: Account[] | undefined): PickerOption<number>[] {
  return (accounts ?? [])
    .filter((account) => account.parent == null)
    .map((account) => ({
      value: account.id,
      label: account.name,
      detail: accountSource(account),
      leading: <AccountIcon account={account} size={30} />,
    }));
}
