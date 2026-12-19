import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { useMoneyText } from "@/components/money";
import {
  BackTop,
  CategoryMark,
  Fact,
  Heading,
  Headline,
  Page,
  Press,
  TopIcon,
  Under,
  Words,
} from "@/components/plain/kit";
import { EDGE, usePlain } from "@/components/plain/theme";
import { budgetState, monthProgress } from "@/lib/budgets";
import { addMonths, formatMonth, today } from "@/lib/date-range";
import { useCategories } from "@/lib/queries/useCategories";
import { useBudgets } from "@/lib/queries/useInsights";

/** What is left to spend, altogether and for each budget. */
export default function BudgetsPage() {
  const params = useLocalSearchParams<{ month?: string }>();
  const now = today().slice(0, 7);
  const [month, setMonth] = useState(params.month ?? now);
  const { data: budgets, isPlaceholderData: stale } = useBudgets(month);
  const { data: categories } = useCategories();
  const moneyText = useMoneyText();
  const data = stale ? undefined : budgets;
  const { daysLeft } = monthProgress(month);
  const find = (id: number | null) => categories?.find((item) => item.id === id);
  const open = (id: number) => router.push({ pathname: "/budget/[id]", params: { id, month } });
  const money = (amount: number) => moneyText(amount, data?.currency ?? "EUR", { cents: false });

  const total = data && budgetState(data.total);
  const others =
    data?.others.filter((item) => item.category_id != null && (item.usual > 0 || item.spent > 0)) ??
    [];
  const none = data?.budgets.length === 0;

  return (
    <Page top={<BackTop />}>
      <Headline>{!data || !total ? " " : none ? "None yet" : money(Math.abs(total.left))}</Headline>
      <Under
        first={
          none
            ? `Budgets for ${formatMonth(month)}`
            : total
              ? `${total.left < 0 ? "over" : "left"} in ${formatMonth(month)}`
              : formatMonth(month)
        }
        rest={
          !none && daysLeft > 0 && month === now
            ? `${daysLeft} ${daysLeft === 1 ? "day" : "days"} to go`
            : null
        }
      >
        <TopIcon
          symbol="chevron.left"
          label="Previous month"
          testID="previous-month"
          onPress={() => setMonth(addMonths(month, -1))}
        />
        <TopIcon
          symbol="chevron.right"
          label="Next month"
          testID="next-month"
          disabled={month >= now}
          onPress={() => setMonth(addMonths(month, 1))}
        />
      </Under>
      <View style={{ marginTop: 28, gap: 28 }}>
        {data?.budgets.map((item) => {
          const { left } = budgetState(item);
          return (
            <Budget
              key={item.category_id}
              testID={`budget-${item.category_id}`}
              name={find(item.category_id)?.name ?? "Category"}
              left={`${money(Math.abs(left))} ${left < 0 ? "over" : "left"}`}
              note={[
                `${money(item.spent)} of ${money(item.budget)}`,
                item.upcoming > 0 ? `${money(item.upcoming)} in bills to come` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              spent={item.spent}
              upcoming={item.upcoming}
              budget={item.budget}
              onPress={() => open(item.category_id)}
            />
          );
        })}
      </View>
      {others.length && data ? (
        <View style={{ marginTop: none ? 0 : 20 }}>
          {none ? (
            <Words quiet style={{ paddingHorizontal: EDGE, paddingBottom: 12 }}>
              Tap a category to give it one.
            </Words>
          ) : (
            <Heading>Without a budget</Heading>
          )}
          {others.map((item) => (
            <Fact
              key={item.category_id}
              testID={`no-budget-${item.category_id}`}
              size={17}
              leading={<CategoryMark icon={find(item.category_id)?.icon} />}
              label={find(item.category_id)?.name ?? "Category"}
              note={item.usual > 0 ? `Usually ${money(item.usual)}` : "New this month"}
              amount={item.spent}
              currency={data.currency}
              onPress={() => open(item.category_id!)}
            />
          ))}
        </View>
      ) : null}
    </Page>
  );
}

const BAR = 20;

/** One budget as a bar that fills up. Bills that are still to come fill it in half. */
function Budget({
  name,
  left,
  note,
  spent,
  upcoming,
  budget,
  onPress,
  testID,
}: {
  name: string;
  left: string;
  note: string;
  spent: number;
  upcoming: number;
  budget: number;
  onPress: () => void;
  testID: string;
}) {
  const plain = usePlain();
  const part = (amount: number) =>
    budget > 0 ? Math.max(0, Math.min(1, amount / budget)) : amount > 0 ? 1 : 0;
  const bar = (amount: number, opacity: number) =>
    part(amount) > 0 ? (
      <View
        style={{
          position: "absolute",
          height: BAR,
          // Never shorter than it is high, or the round ends would not fit.
          minWidth: BAR,
          width: `${part(amount) * 100}%`,
          borderRadius: BAR / 2,
          backgroundColor: plain.accent,
          opacity,
        }}
      />
    ) : null;
  return (
    <Press testID={testID} scale={0.98} onPress={onPress}>
      <View style={{ paddingHorizontal: EDGE, gap: 10 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
          <Words bold size={24} numberOfLines={1} style={{ flexShrink: 1 }}>
            {name}
          </Words>
          <Words bold size={24}>
            {left}
          </Words>
        </View>
        <View style={{ height: BAR, borderRadius: BAR / 2, backgroundColor: plain.soft }}>
          {upcoming > 0 ? bar(spent + upcoming, 0.3) : null}
          {bar(spent, 1)}
        </View>
        <Words quiet size={15}>
          {note}
        </Words>
      </View>
    </Press>
  );
}
