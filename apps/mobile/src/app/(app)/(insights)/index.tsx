import type { SpendingPace } from "@guilders/api/types";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { useMoneyText } from "@/components/money";
import { Months } from "@/components/plain/charts";
import { CategoryMark, Fact, Headline, Page, Pill, Words } from "@/components/plain/kit";
import { EDGE, usePlain } from "@/components/plain/theme";
import { addMonths, formatMonth, monthRange, presetRange, today } from "@/lib/date-range";
import { showTransactions } from "@/lib/navigate";
import { useCategories } from "@/lib/queries/useCategories";
import { useBudgets, useCashFlow, useSpendingPace } from "@/lib/queries/useInsights";
import { NO_CATEGORY } from "@/lib/queries/useTransactions";

const CHART = 210;

/** What went out: one month as a figure, among the months of the year. */
export default function SpendingPage() {
  const year = useCashFlow(presetRange("12-months"));
  const [chosen, setChosen] = useState<string | null>(null);
  const moneyText = useMoneyText();
  const plain = usePlain();
  const now = today().slice(0, 7);
  // Opens on the latest month that has something in it.
  const month =
    chosen ?? year.data?.months.findLast((item) => item.income || item.spending)?.month ?? now;
  const range = monthRange(month);
  const { data: detail, isPlaceholderData: stale } = useCashFlow(year.data ? range : undefined);
  const { data: pace, isPlaceholderData: oldPace } = useSpendingPace(year.data ? month : undefined);
  const { data: budgets } = useBudgets(year.data ? month : undefined);
  const { data: categories } = useCategories();

  // The year already has the month's own figures, so they are there at once.
  const total = year.data?.months.find((item) => item.month === month);
  const data = year.data && {
    currency: year.data.currency,
    income: total?.income ?? 0,
    spending: total?.spending ?? 0,
  };
  const spent = stale ? [] : (detail?.spending_categories.filter((item) => item.amount > 0) ?? []);
  const kept = data ? data.income - data.spending : 0;

  return (
    <Page>
      <Headline>{data ? moneyText(data.spending, data.currency, { cents: false }) : " "}</Headline>
      <View style={{ paddingHorizontal: EDGE, height: 28, flexDirection: "row", gap: 8 }}>
        {data ? (
          <>
            <Words bold size={20}>
              {formatMonth(month)}
            </Words>
            <Words bold quiet size={20} numberOfLines={1} style={{ flexShrink: 1 }}>
              {against(oldPace ? undefined : pace, month, (amount) =>
                moneyText(amount, data.currency, { cents: false }),
              )}
            </Words>
          </>
        ) : null}
      </View>
      <View style={{ height: CHART, marginTop: 28 }}>
        {year.data ? (
          <Months
            height={CHART}
            months={year.data.months.map((item) => ({ month: item.month, value: item.spending }))}
            selected={month}
            onSelect={setChosen}
          />
        ) : null}
      </View>
      <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: EDGE, marginTop: 20 }}>
        <Pill
          wide
          testID="budgets"
          title="Budgets"
          onPress={() => router.push({ pathname: "/(app)/(insights)/budgets", params: { month } })}
        />
        <Pill
          wide
          testID="bills"
          title="Bills"
          onPress={() => router.push("/(app)/(insights)/bills")}
        />
      </View>
      {data ? (
        <>
          <View style={{ marginTop: 24 }}>
            <Fact
              label="Came in"
              amount={data.income}
              currency={data.currency}
              onPress={() => showTransactions({ ...range, type: "income" })}
            />
            <Fact
              label={kept >= 0 ? "Kept" : "Short"}
              amount={Math.abs(kept)}
              currency={data.currency}
            />
          </View>
          <View style={{ marginTop: 20 }}>
            {spent.map((item) => {
              const category = categories?.find((candidate) => candidate.id === item.id);
              const budget = budgets?.budgets.find(
                (candidate) => candidate.category_id === item.id,
              );
              const left = budget ? budget.budget - budget.spent : null;
              return (
                <Fact
                  key={item.id ?? "none"}
                  testID={`category-${item.id ?? "none"}`}
                  size={17}
                  leading={<CategoryMark icon={category?.icon} />}
                  label={category?.name ?? "No category"}
                  note={
                    left == null
                      ? null
                      : `${moneyText(Math.abs(left), data.currency, { cents: false })} ${left < 0 ? "over" : "left"}`
                  }
                  noteColor={left != null && left < 0 ? plain.ink : undefined}
                  amount={item.amount}
                  currency={data.currency}
                  onPress={() =>
                    // Refunds too: they lower what the row says.
                    showTransactions({ ...range, category: item.id ?? NO_CATEGORY })
                  }
                />
              );
            })}
          </View>
        </>
      ) : null}
    </Page>
  );
}

/**
 * How spending compares with the month before. A month that is still going is compared up to this
 * day and time, or it would always look like less.
 */
function against(
  pace: SpendingPace | undefined,
  month: string,
  text: (amount: number) => string,
): string {
  if (!pace) return "";
  const isNow = month === today().slice(0, 7);
  const day = (isNow ? Number(today().slice(8)) : pace.month.length) - 1;
  const before =
    (isNow ? pace.previous_so_far : null) ?? pace.previous[Math.min(day, pace.previous.length - 1)];
  const so = pace.month[day];
  if (so == null || before == null || (pace.previous.at(-1) ?? 0) <= 0) return "";
  const gap = so - before;
  const than = formatMonth(addMonths(month, -1), "short");
  if (Math.abs(gap) < 1) return `same as ${than}`;
  return `${text(Math.abs(gap))} ${gap > 0 ? "over" : "under"} ${than}`;
}
