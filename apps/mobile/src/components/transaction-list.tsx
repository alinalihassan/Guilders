import type { ListedTransaction } from "@guilders/api/types";
import { router } from "expo-router";
import { Platform, Pressable, Text, View } from "react-native";

import { TransactionLogo } from "@/components/logos";
import { Money } from "@/components/money";
import { Divider } from "@/components/ui";
import { formatDay, today, toDay } from "@/lib/date-range";
import { formatTime, isDateOnlyTimestamp } from "@/lib/format-time";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import { useUser } from "@/lib/queries/useUser";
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
  const { data: user } = useUser();
  return {
    accounts: new Map(accounts?.map((account) => [account.id, account.name])),
    categories: new Map(categories?.map((category) => [category.id, category.name])),
    colors: new Map(categories?.map((category) => [category.id, category.color])),
    timeFormat: user?.timeFormat ?? "24",
  };
}

type Names = ReturnType<typeof useTransactionNames>;

/** What a payment was for, as a small label in the category's colour. */
function Tag({ label, color }: { label: string; color?: string | null }) {
  const tint = color?.trim().slice(0, 7);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 22,
        paddingHorizontal: 8,
        borderRadius: 11,
        flexShrink: 1,
        backgroundColor: tint ? `${tint}22` : colors.fill,
      }}
    >
      {tint ? (
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: tint }} />
      ) : null}
      <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: "500", color: colors.label }}>
        {label}
      </Text>
    </View>
  );
}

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
  const isTransfer = item.kind === "transfer";
  const needsCategory = !isTransfer && item.category_id == null;
  const tag = isTransfer
    ? other
      ? `${Number(item.amount) < 0 ? "To" : "From"} ${other}`
      : "Transfer"
    : item.category_id != null
      ? (names.categories.get(item.category_id) ?? "Category")
      : "No category";
  const at = new Date(item.timestamp);
  const details = [
    showDay ? dayHeading(dayOf(item)) : null,
    // A bank that only says the day gets no time: noon would be made up.
    isDateOnlyTimestamp(at) ? null : formatTime(at, names.timeFormat),
    showAccount ? names.accounts.get(item.account_id) : null,
  ].filter(Boolean);
  return (
    <Pressable
      accessibilityRole="button"
      testID={`transaction-${item.id}`}
      onPress={() => router.push(`/transaction/${item.id}`)}
      android_ripple={{ color: colors.fill as string }}
      style={({ pressed }) => [
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          minHeight: 64,
          paddingHorizontal: 16,
          paddingVertical: 10,
        },
        Platform.OS === "ios" && pressed ? { backgroundColor: colors.fill } : null,
      ]}
    >
      <TransactionLogo item={item} />
      <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text
            numberOfLines={1}
            style={{ flex: 1, fontSize: Platform.OS === "ios" ? 17 : 16, color: colors.label }}
          >
            {item.title}
          </Text>
          <Money
            value={item.amount}
            currency={item.currency}
            signed
            style={{
              fontSize: 16,
              fontWeight: "600",
              color: isTransfer ? colors.secondaryLabel : colors.label,
            }}
          />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Tag
            label={tag}
            color={
              needsCategory
                ? "#f59e0b"
                : item.category_id != null && !isTransfer
                  ? names.colors.get(item.category_id)
                  : null
            }
          />
          <Text
            numberOfLines={1}
            style={{ flex: 1, fontSize: 13, color: colors.secondaryLabel, textAlign: "right" }}
          >
            {details.join(" · ")}
          </Text>
        </View>
      </View>
    </Pressable>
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
