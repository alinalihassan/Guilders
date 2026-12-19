import type { Category, ListedTransaction } from "@guilders/api/types";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { EmptyState } from "@/components/empty-state";
import { CategoryIcon, TransactionLogo } from "@/components/logos";
import { Money } from "@/components/money";
import { SheetClose } from "@/components/sheet";
import { Skeleton } from "@/components/skeleton";
import { dayOf, useTransactionNames } from "@/components/transaction-list";
import { Button, Card, Note, Screen } from "@/components/ui";
import { formatDay, presetRange } from "@/lib/date-range";
import { pickCategory } from "@/lib/pickers";
import { useCategories } from "@/lib/queries/useCategories";
import { useCashFlow } from "@/lib/queries/useInsights";
import {
  useBulkUpdateTransactions,
  useRestoreTransactions,
  useTransactionSearch,
} from "@/lib/queries/useTransactions";
import { colors } from "@/theme/colors";

const QUICK = 8;

/**
 * The categories someone is most likely to want, most used first. "Other" is left out: that is
 * where the transaction already is.
 */
function quickCategories(
  categories: Category[] | undefined,
  used: { id: number | null; amount: number }[] | undefined,
  income: boolean,
): Category[] {
  const fitting = (categories ?? []).filter(
    (category) =>
      (category.classification === "income") === income && !/^other/i.test(category.name),
  );
  const rank = new Map((used ?? []).map((item, index) => [item.id, index]));
  return fitting
    .toSorted((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999))
    .slice(0, QUICK);
}

/** One transaction at a time: say what it was, and the next one comes up. */
export default function Review() {
  const { data, isLoading } = useTransactionSearch({ review: true }, { limit: 20 });
  const { data: categories } = useCategories();
  const { data: year } = useCashFlow(presetRange("12-months"));
  const names = useTransactionNames();
  const change = useBulkUpdateTransactions();
  const restore = useRestoreTransactions();
  const [skipped, setSkipped] = useState<number[]>([]);
  const [done, setDone] = useState(0);
  // A sheet covers the app's own messages, so the last change is said here.
  const [last, setLast] = useState<{
    text: string;
    previous: Parameters<typeof restore.mutate>[0];
    count: number;
  } | null>(null);

  const current = data?.items.find((item) => !skipped.includes(item.id));
  const left = Math.max((data?.total ?? 0) - skipped.length, 0);

  const file = (item: ListedTransaction, categoryId: number | null) => {
    const name =
      categoryId == null
        ? (names.categories.get(item.category_id ?? 0) ?? "No category")
        : (names.categories.get(categoryId) ?? "Category");
    change.mutate(
      {
        target: { ids: [item.id] },
        // Without a category it only says "this is right as it is".
        change: categoryId == null ? {} : { category_id: categoryId },
      },
      {
        onSuccess: ({ previous, similar }) => {
          setDone((count) => count + 1 + similar);
          setLast({
            text:
              similar > 0 ? `${item.title} and ${similar} more: ${name}` : `${item.title}: ${name}`,
            previous,
            count: 1 + similar,
          });
        },
      },
    );
  };

  if (isLoading) {
    return (
      <Screen>
        <SheetClose />
        <Skeleton height={220} radius={16} />
        <Skeleton height={240} radius={16} />
      </Screen>
    );
  }

  if (!current) {
    return (
      <Screen contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}>
        <SheetClose />
        <EmptyState
          symbol="checkmark.circle"
          title={left > 0 || skipped.length ? "That's the list" : "All sorted"}
          message={
            skipped.length
              ? `${skipped.length} skipped for now. They stay under To review.`
              : done > 0
                ? `${done} ${done === 1 ? "transaction has" : "transactions have"} a category now.`
                : "Nothing needs a category."
          }
          action={{ label: "Done", onPress: () => router.back() }}
        />
      </Screen>
    );
  }

  const income = Number(current.amount) > 0;
  const quick = quickCategories(
    categories,
    income ? year?.income_categories : year?.spending_categories,
    income,
  );
  const filed = current.category_id != null ? names.categories.get(current.category_id) : null;
  const bank = current.description?.trim();

  return (
    <Screen>
      <SheetClose />
      <Card style={{ padding: 20, alignItems: "center", gap: 6 }}>
        <TransactionLogo item={current} size={56} />
        <Text
          numberOfLines={2}
          style={{
            fontSize: 20,
            fontWeight: "700",
            color: colors.label,
            textAlign: "center",
            marginTop: 6,
          }}
        >
          {current.title}
        </Text>
        <Money
          value={current.amount}
          currency={current.currency}
          signed
          style={{ fontSize: 32, fontWeight: "700" }}
        />
        <Note style={{ textAlign: "center" }}>
          {formatDay(dayOf(current), { weekday: true, year: true })}
          {names.accounts.get(current.account_id)
            ? ` · ${names.accounts.get(current.account_id)}`
            : ""}
        </Note>
        {bank && bank.toLowerCase() !== current.title.toLowerCase() ? (
          <Note style={{ textAlign: "center", fontSize: 13 }}>{bank}</Note>
        ) : null}
      </Card>

      <View style={{ gap: 10 }}>
        <View
          style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 4 }}
        >
          <Text style={{ fontSize: 20, fontWeight: "700", color: colors.label }}>What was it?</Text>
          <Note style={{ alignSelf: "flex-end" }}>{left.toLocaleString()} to go</Note>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {quick.map((category) => (
            <Pressable
              key={category.id}
              accessibilityRole="button"
              accessibilityLabel={category.name}
              testID={`review-category-${category.id}`}
              disabled={change.isPending}
              onPress={() => file(current, category.id)}
              style={({ pressed }) => ({
                width: "48.8%",
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                padding: 10,
                borderRadius: 14,
                borderCurve: "continuous",
                backgroundColor: colors.groupedCard,
                opacity: pressed || change.isPending ? 0.6 : 1,
              })}
            >
              <CategoryIcon category={category} size={32} />
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, color: colors.label }}>
                {category.name}
              </Text>
            </Pressable>
          ))}
        </View>
        <Button
          testID="review-more"
          title="Another Category"
          variant="tinted"
          onPress={() =>
            pickCategory({
              categories,
              value: current.category_id,
              onSelect: (id) => {
                if (id != null) file(current, id);
              },
            })
          }
        />
      </View>

      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button
          testID="review-skip"
          title="Skip"
          variant="tinted"
          style={{ flex: 1 }}
          onPress={() => setSkipped((ids) => [...ids, current.id])}
        />
        <Button
          testID="review-keep"
          title={filed ? `Keep ${filed}` : "No Category"}
          variant="tinted"
          style={{ flex: 1.6 }}
          disabled={change.isPending}
          onPress={() => file(current, null)}
        />
      </View>
      {last ? (
        <View
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}
        >
          <Note style={{ flexShrink: 1 }}>{last.text}</Note>
          <Pressable
            accessibilityRole="button"
            testID="review-undo"
            hitSlop={10}
            onPress={() => {
              restore.mutate(last.previous);
              setDone((count) => count - last.count);
              setLast(null);
            }}
          >
            <Text style={{ fontSize: 15, fontWeight: "600", color: colors.accent }}>Undo</Text>
          </Pressable>
        </View>
      ) : (
        <Note style={{ textAlign: "center" }}>
          The same shop follows your choice, now and later.{" "}
          <Text
            accessibilityRole="link"
            style={{ color: colors.accent }}
            onPress={() => router.push(`/transaction/${current.id}`)}
          >
            Open it
          </Text>
        </Note>
      )}
    </Screen>
  );
}
