import type { ListedTransaction } from "@guilders/api/types";
import { router } from "expo-router";
import { Text, View } from "react-native";

import { TransactionLogo } from "@/components/logos";
import { Money } from "@/components/money";
import { Divider, Row } from "@/components/ui";
import { formatDay, today, toDay } from "@/lib/date-range";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import { colors } from "@/theme/colors";

export function dayHeading(day: string): string {
  if (day === today()) return "Today";
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (day === toDay(yesterday)) return "Yesterday";
  return formatDay(day, { weekday: true });
}

export const dayOf = (item: Pick<ListedTransaction, "timestamp">) =>
  String(item.timestamp).slice(0, 10);

/** Names by id, for the line under a transaction. */
export function useTransactionNames() {
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  return {
    accounts: new Map(accounts?.map((account) => [account.id, account.name])),
    categories: new Map(categories?.map((category) => [category.id, category.name])),
  };
}

type Names = ReturnType<typeof useTransactionNames>;

/** One transaction: who, what for, and how much. Opens it when tapped. */
export function TransactionRow({
  item,
  names,
  showAccount = true,
  showDay = false,
}: {
  item: ListedTransaction;
  names: Names;
  showAccount?: boolean;
  /** For short lists without day headings. */
  showDay?: boolean;
}) {
  const other = item.other_account_id != null ? names.accounts.get(item.other_account_id) : null;
  const category =
    item.kind === "transfer"
      ? other
        ? `${Number(item.amount) < 0 ? "To" : "From"} ${other}`
        : "Transfer"
      : item.category_id != null
        ? names.categories.get(item.category_id)
        : "No category";
  const details = [
    showDay ? dayHeading(dayOf(item)) : null,
    category,
    showAccount ? names.accounts.get(item.account_id) : null,
  ].filter(Boolean);
  const needsCategory = item.kind !== "transfer" && item.category_id == null;
  return (
    <Row
      testID={`transaction-${item.id}`}
      title={item.title}
      subtitle={details.join(" · ")}
      leading={<TransactionLogo item={item} />}
      trailing={
        <View style={{ alignItems: "flex-end", gap: 2 }}>
          <Money
            value={item.amount}
            currency={item.currency}
            signed
            style={{
              fontSize: 16,
              fontWeight: "500",
              color: item.kind === "transfer" ? colors.secondaryLabel : colors.label,
            }}
          />
          {needsCategory ? (
            <View
              style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.attention }}
            />
          ) : null}
        </View>
      }
      onPress={() => router.push(`/transaction/${item.id}`)}
    />
  );
}

/** A short list inside a card, such as the latest few on Home. */
export function TransactionRows({
  items,
  showAccount = true,
}: {
  items: ListedTransaction[];
  showAccount?: boolean;
}) {
  const names = useTransactionNames();
  return (
    <>
      {items.map((item, index) => (
        <View key={item.id}>
          {index > 0 ? <Divider inset={64} /> : null}
          <TransactionRow item={item} names={names} showAccount={showAccount} showDay />
        </View>
      ))}
    </>
  );
}

export function DayHeader({ day, total }: { day: string; total?: React.ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "baseline",
        paddingHorizontal: 16,
        paddingTop: 18,
        paddingBottom: 8,
        backgroundColor: colors.groupedBackground,
      }}
    >
      <Text style={{ fontSize: 14, fontWeight: "600", color: colors.secondaryLabel }}>
        {dayHeading(day)}
      </Text>
      {total}
    </View>
  );
}
