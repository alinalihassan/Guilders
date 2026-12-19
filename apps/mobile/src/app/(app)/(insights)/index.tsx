import type { Budgets, CashFlow, Category, Recurring } from "@guilders/api/types";
import { router, useLocalSearchParams } from "expo-router";
import { Stack } from "expo-router/stack";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Bar, CashFlowChart } from "@/components/charts";
import { EmptyState } from "@/components/empty-state";
import { CategoryIcon, MerchantLogo, RecurringLogo } from "@/components/logos";
import { Money, useMoneyText } from "@/components/money";
import { PaceNote } from "@/components/pace-note";
import { Segmented } from "@/components/segmented";
import { RowsSkeleton, Skeleton } from "@/components/skeleton";
import { SymbolView } from "@/components/symbol";
import { hideAmountsButton, settingsButton } from "@/components/toolbar-buttons";
import { Card, Note, Row, Screen, Section } from "@/components/ui";
import { useRefresh } from "@/hooks/use-refresh";
import { budgetState, monthProgress } from "@/lib/budgets";
import {
  addMonths,
  formatDay,
  formatMonth,
  monthRange,
  presetRange,
  today,
} from "@/lib/date-range";
import { showTransactions } from "@/lib/navigate";
import { useCategories } from "@/lib/queries/useCategories";
import { useBudgets, useCashFlow, useRecurring, useSpendingPace } from "@/lib/queries/useInsights";
import { useMerchants } from "@/lib/queries/useMerchants";
import { NO_CATEGORY } from "@/lib/queries/useTransactions";
import { CADENCE_LABEL, daysUntil, occurrencesIn } from "@/lib/recurring";
import { usePref } from "@/stores/prefs";
import { chartColors, colors } from "@/theme/colors";

const VIEWS = [
  { key: "spending", label: "Cash Flow" },
  { key: "budgets", label: "Budgets" },
  { key: "recurring", label: "Recurring" },
] as const;
type View_ = (typeof VIEWS)[number]["key"];

export default function Insights() {
  const params = useLocalSearchParams<{ view?: string }>();
  const [view, setView] = useState<View_>("spending");
  const [asked, setAsked] = useState<string>();
  // Home links straight to one of the views.
  if (params.view !== asked) {
    setAsked(params.view);
    const wanted = VIEWS.find((item) => item.key === params.view);
    if (wanted) setView(wanted.key);
  }
  const year = useCashFlow(presetRange("12-months"));
  const [chosen, setChosen] = useState<string>();
  // Starts at the latest month with something in it, which isn't always this one.
  const latest = year.data?.months.findLast((item) => item.income || item.spending)?.month;
  const month = chosen ?? latest ?? today().slice(0, 7);
  const refresh = useRefresh();
  const amountsHidden = usePref("amountsHidden");

  return (
    <>
      <Stack.Toolbar placement="right" tintColor={colors.label}>
        {hideAmountsButton(amountsHidden)}
        {settingsButton()}
      </Stack.Toolbar>
      <Screen {...refresh}>
        <Segmented options={VIEWS} value={view} onChange={setView} />
        {view === "recurring" ? (
          <RecurringView />
        ) : (
          <>
            <MonthStepper month={month} onChange={setChosen} />
            {view === "spending" ? (
              <CashFlowView
                month={month}
                year={year.data}
                loading={year.isLoading}
                onMonth={setChosen}
              />
            ) : (
              <BudgetsView month={month} />
            )}
          </>
        )}
      </Screen>
    </>
  );
}

function MonthStepper({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  const isNow = month >= today().slice(0, 7);
  const arrow = (direction: -1 | 1, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={direction < 0 ? "Previous month" : "Next month"}
      testID={direction < 0 ? "previous-month" : "next-month"}
      disabled={disabled}
      hitSlop={10}
      onPress={() => onChange(addMonths(month, direction))}
      style={{
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.groupedCard,
        opacity: disabled ? 0.35 : 1,
        transform: [{ scaleX: direction }],
      }}
    >
      <SymbolView
        name="chevron.right"
        size={14}
        weight="semibold"
        tintColor={colors.label as string}
      />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      {arrow(-1, false)}
      <Text style={{ fontSize: 20, fontWeight: "700", color: colors.label }}>
        {formatMonth(month)}
      </Text>
      {arrow(1, isNow)}
    </View>
  );
}

function Stat({
  label,
  value,
  currency,
  color,
}: {
  label: string;
  value: number;
  currency: string;
  color?: string;
}) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {color ? (
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
        ) : null}
        <Text style={{ fontSize: 13, color: colors.secondaryLabel }}>{label}</Text>
      </View>
      <Money
        value={value}
        currency={currency}
        cents={false}
        adjustsFontSizeToFit
        numberOfLines={1}
        style={{ fontSize: 20, fontWeight: "700" }}
      />
    </View>
  );
}

function CashFlowView({
  month,
  year,
  loading,
  onMonth,
}: {
  month: string;
  year: CashFlow | undefined;
  loading: boolean;
  onMonth: (month: string) => void;
}) {
  const range = monthRange(month);
  const { data, isLoading } = useCashFlow(range);
  const { data: pace } = useSpendingPace(month);
  const { data: categories } = useCategories();
  const { data: merchants } = useMerchants();
  const palette = chartColors();

  if (loading || isLoading || !data) {
    return (
      <>
        <Skeleton height={260} radius={16} />
        <Card>
          <RowsSkeleton rows={5} />
        </Card>
      </>
    );
  }
  const empty = !data.income && !data.spending;
  const shops = data.merchants.filter((item) => item.amount > 0 && item.id != null).slice(0, 5);

  return (
    <>
      <Card style={{ padding: 16, gap: 16 }}>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Stat label="In" value={data.income} currency={data.currency} color={palette.income} />
          <Stat
            label="Out"
            value={data.spending}
            currency={data.currency}
            color={palette.spending}
          />
          <Stat label="Kept" value={data.income - data.spending} currency={data.currency} />
        </View>
        {year?.months.length ? (
          <CashFlowChart months={year.months} selected={month} onSelect={onMonth} />
        ) : null}
        {pace && data.spending > 0 ? <PaceNote pace={pace} month={month} /> : null}
      </Card>
      {empty ? (
        <EmptyState
          symbol="chart.bar"
          title="Nothing this month"
          message="There are no transactions in this month."
          style={{ flex: 0, paddingVertical: 40 }}
        />
      ) : null}
      <Buckets
        title="Spending"
        items={data.spending_categories}
        currency={data.currency}
        categories={categories}
        color={palette.spending}
        onPress={(id) =>
          showTransactions({ ...range, type: "spending", category: id ?? NO_CATEGORY })
        }
      />
      <Buckets
        title="Income"
        items={data.income_categories}
        currency={data.currency}
        categories={categories}
        color={palette.income}
        onPress={(id) =>
          showTransactions({ ...range, type: "income", category: id ?? NO_CATEGORY })
        }
      />
      {shops.length ? (
        <Section title="Where It Went" inset={64}>
          {shops.map((item) => {
            const merchant = merchants?.find((candidate) => candidate.id === item.id);
            return (
              <Row
                key={item.id}
                title={merchant?.name ?? "Unknown"}
                subtitle={`${item.count} ${item.count === 1 ? "payment" : "payments"}`}
                leading={<MerchantLogo name={merchant?.name ?? "?"} logoUrl={merchant?.logo_url} />}
                trailing={
                  <Money
                    value={item.amount}
                    currency={data.currency}
                    style={{ fontSize: 16, fontWeight: "500" }}
                  />
                }
                onPress={() => showTransactions({ ...range, merchant: item.id ?? undefined })}
              />
            );
          })}
        </Section>
      ) : null}
    </>
  );
}

function Buckets({
  title,
  items,
  currency,
  categories,
  color,
  onPress,
}: {
  title: string;
  items: CashFlow["spending_categories"];
  currency: string;
  categories: Category[] | undefined;
  color: string;
  onPress: (id: number | null) => void;
}) {
  const shown = items.filter((item) => item.amount > 0);
  if (shown.length === 0) return null;
  const largest = Math.max(...shown.map((item) => item.amount));
  const total = shown.reduce((sum, item) => sum + item.amount, 0);
  return (
    <Section
      title={title}
      inset={64}
      action={
        <Money
          value={total}
          currency={currency}
          cents={false}
          style={{ fontSize: 16, color: colors.secondaryLabel }}
        />
      }
    >
      {shown.map((item) => {
        const category = categories?.find((candidate) => candidate.id === item.id);
        return (
          <Pressable
            key={item.id ?? "none"}
            accessibilityRole="button"
            onPress={() => onPress(item.id)}
            style={{ flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 11 }}
          >
            <CategoryIcon category={category} />
            <View style={{ flex: 1, gap: 7, justifyContent: "center" }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <Text numberOfLines={1} style={{ fontSize: 16, color: colors.label, flex: 1 }}>
                  {category?.name ?? "No category"}
                </Text>
                <Money
                  value={item.amount}
                  currency={currency}
                  cents="auto"
                  style={{ fontSize: 15 }}
                />
              </View>
              <Bar ratio={item.amount / largest} color={color} />
            </View>
          </Pressable>
        );
      })}
    </Section>
  );
}

function BudgetLine({
  category,
  item,
  currency,
  month,
  marker,
}: {
  category: Category | undefined;
  item: Budgets["budgets"][number];
  currency: string;
  month: string;
  marker?: number;
}) {
  const palette = chartColors();
  const moneyText = useMoneyText();
  const { left, status } = budgetState(item);
  return (
    <Pressable
      accessibilityRole="button"
      testID={`budget-${item.category_id}`}
      onPress={() =>
        router.push({ pathname: "/budget/[id]", params: { id: item.category_id, month } })
      }
      style={{ flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 11 }}
    >
      <CategoryIcon category={category} />
      <View style={{ flex: 1, gap: 7, justifyContent: "center" }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <Text numberOfLines={1} style={{ fontSize: 16, color: colors.label, flex: 1 }}>
            {category?.name ?? "Category"}
          </Text>
          <Text style={{ fontSize: 15, color: colors.secondaryLabel }}>
            <Money
              value={Math.abs(left)}
              currency={currency}
              cents={false}
              style={{ fontSize: 15 }}
            />{" "}
            <Text style={left < 0 ? { color: colors.destructive } : null}>
              {left < 0 ? "over" : `left of ${moneyText(item.budget, currency, { cents: false })}`}
            </Text>
          </Text>
        </View>
        <Bar
          ratio={item.budget > 0 ? item.spent / item.budget : 1}
          marker={marker}
          color={
            status === "over"
              ? palette.over
              : status === "short"
                ? (colors.attention as string)
                : undefined
          }
        />
      </View>
    </Pressable>
  );
}

function BudgetsView({ month }: { month: string }) {
  const { data, isLoading } = useBudgets(month);
  const { data: categories } = useCategories();
  const palette = chartColors();
  const moneyText = useMoneyText();
  const isNow = month === today().slice(0, 7);
  const progress = monthProgress(month);

  if (isLoading || !data) {
    return (
      <Card>
        <RowsSkeleton rows={6} />
      </Card>
    );
  }
  const find = (id: number | null) => categories?.find((item) => item.id === id);
  const others = data.others.filter(
    (item) => item.category_id != null && (item.usual > 0 || item.spent > 0),
  );
  const total = budgetState(data.total);

  return (
    <>
      {data.budgets.length === 0 ? (
        <Card style={{ padding: 20, gap: 8 }}>
          <Text style={{ fontSize: 20, fontWeight: "700", color: colors.label }}>
            No budgets yet
          </Text>
          <Note style={{ fontSize: 16, lineHeight: 22 }}>
            A budget is an amount a category gets every month. Tap a category below to give it one,
            starting from what you usually spend.
          </Note>
        </Card>
      ) : (
        <>
          <Card style={{ padding: 16, gap: 10 }}>
            <Text style={{ fontSize: 15, color: colors.secondaryLabel }}>
              {total.left < 0 ? "Over your budgets by" : "Left in your budgets"}
            </Text>
            <Money
              value={Math.abs(total.left)}
              currency={data.currency}
              cents={false}
              style={{
                fontSize: 34,
                fontWeight: "700",
                color: total.left < 0 ? colors.destructive : colors.label,
              }}
            />
            <Bar
              ratio={data.total.budget > 0 ? data.total.spent / data.total.budget : 1}
              marker={isNow ? progress.gone : undefined}
              color={total.status === "over" ? palette.over : undefined}
            />
            <Note>
              <Money
                value={data.total.spent}
                currency={data.currency}
                cents={false}
                style={{ color: colors.secondaryLabel }}
              />{" "}
              spent of{" "}
              <Money
                value={data.total.budget}
                currency={data.currency}
                cents={false}
                style={{ color: colors.secondaryLabel }}
              />
              {data.total.upcoming > 0 ? (
                <>
                  ,{" "}
                  <Money
                    value={data.total.upcoming}
                    currency={data.currency}
                    cents={false}
                    style={{ color: colors.secondaryLabel }}
                  />{" "}
                  in bills still to come
                </>
              ) : null}
              {isNow && progress.daysLeft > 0
                ? `. ${progress.daysLeft} ${progress.daysLeft === 1 ? "day" : "days"} to go.`
                : "."}
            </Note>
          </Card>
          <Section title="Budgets" inset={64}>
            {data.budgets.map((item) => (
              <BudgetLine
                key={item.category_id}
                item={item}
                category={find(item.category_id)}
                currency={data.currency}
                month={month}
                marker={isNow ? progress.gone : undefined}
              />
            ))}
          </Section>
        </>
      )}
      {others.length ? (
        <Section
          title="Without a Budget"
          inset={64}
          footer="What is usually spent is the middle one of the six months before."
        >
          {others.map((item) => {
            const category = find(item.category_id);
            return (
              <Row
                key={item.category_id}
                testID={`no-budget-${item.category_id}`}
                title={category?.name ?? "Category"}
                subtitle={
                  item.usual > 0
                    ? `Usually ${moneyText(item.usual, data.currency, { cents: false })} a month`
                    : "New this month"
                }
                leading={<CategoryIcon category={category} />}
                trailing={
                  <Money
                    value={item.spent}
                    currency={data.currency}
                    cents="auto"
                    style={{ fontSize: 16, fontWeight: "500" }}
                  />
                }
                chevron
                onPress={() =>
                  router.push({
                    pathname: "/budget/[id]",
                    params: { id: item.category_id!, month },
                  })
                }
              />
            );
          })}
        </Section>
      ) : null}
    </>
  );
}

function RecurringView() {
  const { data, isLoading } = useRecurring();
  const { data: merchants } = useMerchants();
  const { data: categories } = useCategories();

  if (isLoading || !data) {
    return (
      <Card>
        <RowsSkeleton rows={6} />
      </Card>
    );
  }
  if (data.length === 0) {
    return (
      <EmptyState
        symbol="repeat"
        title="Nothing recurring yet"
        message="Bills, subscriptions and pay show up here once they've come by a few times. Or open a transaction and say that it repeats."
        style={{ flex: 0, paddingVertical: 60 }}
      />
    );
  }
  const byNext = (a: Recurring, b: Recurring) => a.next_date.localeCompare(b.next_date);
  const bills = data.filter((item) => item.last_amount < 0).toSorted(byNext);
  const income = data.filter((item) => item.last_amount >= 0).toSorted(byNext);
  const monthly = (items: Recurring[]) =>
    items.reduce((sum, item) => sum + Math.abs(item.monthly_converted), 0);

  // The day it left the account this month, for the ones that are done until the next.
  const thisMonth = today().slice(0, 7);
  const paidOn = (item: Recurring) =>
    item.history.findLast((payment) => payment.date.startsWith(thisMonth))?.date;

  const rows = (items: Recurring[]) =>
    items.map((item) => {
      const merchant = merchants?.find((candidate) => candidate.id === item.merchant_id);
      const category = categories?.find((candidate) => candidate.id === item.category_id);
      return (
        <Row
          key={item.key}
          testID={`recurring-${item.key}`}
          title={merchant?.name ?? "Payment"}
          subtitle={
            item.missed_date
              ? `Expected ${formatDay(item.missed_date)}, not seen since`
              : paidOn(item)
                ? `Paid ${formatDay(paidOn(item)!)} · next ${formatDay(item.next_date)}`
                : `${CADENCE_LABEL[item.cadence]} · ${formatDay(item.next_date)}, ${daysUntil(item.next_date)}`
          }
          leading={<RecurringLogo merchant={merchant} category={category} />}
          trailing={
            <Money
              value={item.last_amount}
              currency={item.currency}
              signed
              style={{ fontSize: 16, fontWeight: "500" }}
            />
          }
          onPress={() => router.push({ pathname: "/recurring/[key]", params: { key: item.key } })}
        />
      );
    });

  return (
    <>
      <RecurringTotals bills={monthly(bills)} income={monthly(income)} items={bills} />
      {bills.length ? (
        <Section title="Bills & Subscriptions" inset={64}>
          {rows(bills)}
        </Section>
      ) : null}
      {income.length ? (
        <Section title="Income" inset={64}>
          {rows(income)}
        </Section>
      ) : null}
    </>
  );
}

function RecurringTotals({
  bills,
  income,
  items,
}: {
  bills: number;
  income: number;
  items: Recurring[];
}) {
  const { data } = useCashFlow(presetRange("this-month"));
  const currency = data?.currency ?? "EUR";
  const palette = chartColors();
  // What this month's bills come to, and how much of that has left the account already.
  const month = today().slice(0, 7);
  let paid = 0;
  let coming = 0;
  let open = 0;
  for (const item of items) {
    // Amounts are in the payment's own currency; this is what one of them is in the user's.
    const rate = item.monthly_amount ? item.monthly_converted / item.monthly_amount : 1;
    for (const occurrence of occurrencesIn(item, month)) {
      const amount = Math.abs(occurrence.amount * rate);
      if (occurrence.paid) paid += amount;
      else {
        coming += amount;
        open += 1;
      }
    }
  }
  const total = paid + coming;
  return (
    <Card style={{ padding: 16, gap: 14 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Stat label="Bills a month" value={bills} currency={currency} color={palette.spending} />
        <Stat label="Income a month" value={income} currency={currency} color={palette.income} />
      </View>
      {total > 0 ? (
        <View style={{ gap: 8 }}>
          <Bar ratio={paid / total} color={palette.spending} />
          <Note>
            <Money
              value={paid}
              currency={currency}
              cents={false}
              style={{ color: colors.label, fontWeight: "600" }}
            />{" "}
            of{" "}
            <Money
              value={total}
              currency={currency}
              cents={false}
              style={{ color: colors.secondaryLabel }}
            />{" "}
            paid in {formatMonth(month)}
            {open > 0 ? `, ${open} still to come` : ""}
          </Note>
        </View>
      ) : null}
    </Card>
  );
}
