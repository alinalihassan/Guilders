import type { Budgets, CashFlow, Category, Recurring } from "@guilders/api/types";
import { router, useLocalSearchParams } from "expo-router";
import { Stack } from "expo-router/stack";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { CashFlowChart, Ring, ShareBar } from "@/components/charts";
import { EmptyState } from "@/components/empty-state";
import { CategoryIcon, MerchantLogo, RecurringLogo } from "@/components/logos";
import { Money, useMoneyText } from "@/components/money";
import { PaceNote } from "@/components/pace-note";
import { Segmented } from "@/components/segmented";
import { RowsSkeleton, Skeleton } from "@/components/skeleton";
import { SymbolView } from "@/components/symbol";
import { hideAmountsButton, settingsButton } from "@/components/toolbar-buttons";
import { Card, Divider, Note, Row, Screen, Section } from "@/components/ui";
import { useRefresh } from "@/hooks/use-refresh";
import { budgetState, monthProgress } from "@/lib/budgets";
import { DEFAULT_CATEGORY_COLOR } from "@/lib/config";
import {
  addMonths,
  formatDay,
  formatMonth,
  monthRange,
  presetRange,
  today,
} from "@/lib/date-range";
import { formatPercent } from "@/lib/money";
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
        style={{ fontSize: 17, fontWeight: "600" }}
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
  const kept = data.income - data.spending;
  const shops = data.merchants.filter((item) => item.amount > 0 && item.id != null).slice(0, 5);

  return (
    <>
      <Card>
        <View style={{ padding: 16, gap: 2 }}>
          <Text style={{ fontSize: 15, fontWeight: "500", color: colors.secondaryLabel }}>
            {kept >= 0 ? "Kept" : "Short"}
          </Text>
          <Money
            value={Math.abs(kept)}
            currency={data.currency}
            cents={false}
            style={{
              fontSize: 34,
              lineHeight: 40,
              fontWeight: "700",
              letterSpacing: -0.8,
              color: kept >= 0 ? colors.label : colors.destructive,
            }}
          />
          {pace && data.spending > 0 ? <PaceNote pace={pace} month={month} /> : null}
          {year?.months.length ? (
            <View style={{ marginTop: 12 }}>
              <CashFlowChart months={year.months} selected={month} onSelect={onMonth} />
            </View>
          ) : null}
        </View>
        <Divider />
        <View style={{ flexDirection: "row", padding: 16, gap: 12 }}>
          <Stat
            label="Came in"
            value={data.income}
            currency={data.currency}
            color={palette.income}
          />
          <Stat
            label="Spent"
            value={data.spending}
            currency={data.currency}
            color={palette.spending}
          />
        </View>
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
        onPress={(id) =>
          showTransactions({ ...range, type: "spending", category: id ?? NO_CATEGORY })
        }
      />
      <Buckets
        title="Income"
        items={data.income_categories}
        currency={data.currency}
        categories={categories}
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
                    cents={false}
                    style={{ fontSize: 16, fontWeight: "600" }}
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

/** Categories by size: one bar for the whole, then a row for each. */
function Buckets({
  title,
  items,
  currency,
  categories,
  onPress,
}: {
  title: string;
  items: CashFlow["spending_categories"];
  currency: string;
  categories: Category[] | undefined;
  onPress: (id: number | null) => void;
}) {
  const shown = items.filter((item) => item.amount > 0);
  if (shown.length === 0) return null;
  const total = shown.reduce((sum, item) => sum + item.amount, 0);
  const find = (id: number | null) => categories?.find((item) => item.id === id);
  return (
    <Section
      title={title}
      inset={64}
      action={
        <Money
          value={total}
          currency={currency}
          cents={false}
          style={{ fontSize: 17, fontWeight: "600" }}
        />
      }
    >
      {shown.map((item, index) => (
        <View key={item.id ?? "none"}>
          {index === 0 && shown.length > 1 ? (
            <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 }}>
              <ShareBar
                parts={shown.map((part) => ({
                  key: part.id ?? "none",
                  value: part.amount,
                  color: find(part.id)?.color?.trim() || DEFAULT_CATEGORY_COLOR,
                }))}
              />
            </View>
          ) : null}
          <Row
            title={find(item.id)?.name ?? "No category"}
            subtitle={`${item.count} ${item.count === 1 ? "payment" : "payments"}`}
            leading={<CategoryIcon category={find(item.id)} />}
            trailing={
              <View style={{ alignItems: "flex-end", gap: 2 }}>
                <Money
                  value={item.amount}
                  currency={currency}
                  cents={false}
                  style={{ fontSize: 16, fontWeight: "600" }}
                />
                <Text style={{ fontSize: 14, color: colors.secondaryLabel }}>
                  {formatPercent(item.amount / total)}
                </Text>
              </View>
            }
            onPress={() => onPress(item.id)}
          />
        </View>
      ))}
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
  // Spending faster than the days are passing.
  const behind =
    marker != null && left >= 0 && item.budget > 0 && item.spent / item.budget > marker + 0.1;
  return (
    <Pressable
      accessibilityRole="button"
      testID={`budget-${item.category_id}`}
      onPress={() =>
        router.push({ pathname: "/budget/[id]", params: { id: item.category_id, month } })
      }
      style={({ pressed }) => [
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingHorizontal: 16,
          paddingVertical: 10,
        },
        pressed ? { backgroundColor: colors.fill } : null,
      ]}
    >
      <Ring
        size={48}
        ratio={item.budget > 0 ? item.spent / item.budget : 1}
        color={
          status === "over"
            ? palette.over
            : status === "short"
              ? (colors.attention as string)
              : (category?.color ?? undefined)
        }
      >
        <CategoryIcon category={category} size={20} bare />
      </Ring>
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={{ fontSize: 17, color: colors.label }}>
          {category?.name ?? "Category"}
        </Text>
        <Text numberOfLines={1} style={{ fontSize: 14, color: colors.secondaryLabel }}>
          {moneyText(item.spent, currency, { cents: false })} of{" "}
          {moneyText(item.budget, currency, { cents: false })}
          {behind ? " · ahead of the month" : ""}
        </Text>
      </View>
      <View style={{ alignItems: "flex-end", gap: 2 }}>
        <Money
          value={Math.abs(left)}
          currency={currency}
          cents={false}
          style={{
            fontSize: 17,
            fontWeight: "600",
            color: left < 0 ? colors.destructive : colors.label,
          }}
        />
        <Text
          style={{ fontSize: 13, color: left < 0 ? colors.destructive : colors.secondaryLabel }}
        >
          {left < 0 ? "over" : "left"}
        </Text>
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
          <Card style={{ padding: 16, flexDirection: "row", alignItems: "center", gap: 16 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 15, fontWeight: "500", color: colors.secondaryLabel }}>
                {total.left < 0 ? "Over your budgets by" : "Left in your budgets"}
              </Text>
              <Money
                value={Math.abs(total.left)}
                currency={data.currency}
                cents={false}
                style={{
                  fontSize: 34,
                  lineHeight: 40,
                  fontWeight: "700",
                  letterSpacing: -0.8,
                  color: total.left < 0 ? colors.destructive : colors.label,
                }}
              />
              <Note>
                <Money
                  value={data.total.spent}
                  currency={data.currency}
                  cents={false}
                  style={{ color: colors.secondaryLabel }}
                />{" "}
                of{" "}
                <Money
                  value={data.total.budget}
                  currency={data.currency}
                  cents={false}
                  style={{ color: colors.secondaryLabel }}
                />{" "}
                spent
                {isNow && progress.daysLeft > 0
                  ? ` · ${progress.daysLeft} ${progress.daysLeft === 1 ? "day" : "days"} to go`
                  : ""}
              </Note>
              {data.total.upcoming > 0 ? (
                <Note>
                  <Money
                    value={data.total.upcoming}
                    currency={data.currency}
                    cents={false}
                    style={{ color: colors.secondaryLabel }}
                  />{" "}
                  in bills still to come
                </Note>
              ) : null}
            </View>
            <Ring
              size={92}
              ratio={data.total.budget > 0 ? data.total.spent / data.total.budget : 1}
              color={total.status === "over" ? palette.over : palette.ink}
            >
              <Text style={{ fontSize: 20, fontWeight: "700", color: colors.label }}>
                {formatPercent(data.total.budget > 0 ? data.total.spent / data.total.budget : 1)}
              </Text>
              <Text style={{ fontSize: 11, color: colors.secondaryLabel }}>used</Text>
            </Ring>
          </Card>
          <Section title="Budgets" inset={76}>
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
                    cents={false}
                    style={{ fontSize: 16, fontWeight: "600" }}
                  />
                }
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
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Money
                value={item.last_amount}
                currency={item.currency}
                signed
                style={{ fontSize: 16, fontWeight: "600" }}
              />
              {paidOn(item) ? (
                <SymbolView
                  name="checkmark.circle"
                  size={18}
                  tintColor={colors.positive as string}
                />
              ) : null}
            </View>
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
  // What each day of the month has: nothing, a bill that was paid, or one that is still to come.
  const days = new Map<number, "paid" | "coming">();
  for (const item of items) {
    // Amounts are in the payment's own currency; this is what one of them is in the user's.
    const rate = item.monthly_amount ? item.monthly_converted / item.monthly_amount : 1;
    for (const occurrence of occurrencesIn(item, month)) {
      const amount = Math.abs(occurrence.amount * rate);
      const day = Number(occurrence.day.slice(8));
      if (occurrence.paid) {
        paid += amount;
        if (!days.has(day)) days.set(day, "paid");
      } else {
        coming += amount;
        open += 1;
        days.set(day, "coming");
      }
    }
  }
  const length = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
  const now = Number(today().slice(8));
  const total = paid + coming;
  return (
    <Card style={{ padding: 16, gap: 14 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Stat label="Bills a month" value={bills} currency={currency} color={palette.spending} />
        <Stat label="Income a month" value={income} currency={currency} color={palette.income} />
      </View>
      {total > 0 ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-end", height: 30 }}>
            {Array.from({ length }, (_, index) => {
              const day = index + 1;
              const kind = days.get(day);
              return (
                <View key={day} style={{ flex: 1, alignItems: "center", gap: 5 }}>
                  <View
                    style={{
                      width: kind ? 8 : 3,
                      height: kind ? 8 : 3,
                      borderRadius: 4,
                      marginBottom: kind ? 0 : 2.5,
                      backgroundColor:
                        kind === "coming"
                          ? colors.accent
                          : kind === "paid"
                            ? colors.positive
                            : colors.tertiaryLabel,
                    }}
                  />
                  <Text
                    style={{
                      fontSize: 10,
                      height: 13,
                      fontWeight: day === now ? "700" : "400",
                      color: day === now ? colors.label : colors.secondaryLabel,
                    }}
                  >
                    {day === now ||
                    day === 1 ||
                    day === length ||
                    (day % 5 === 0 && Math.abs(day - now) > 1 && length - day > 1)
                      ? day
                      : ""}
                  </Text>
                </View>
              );
            })}
          </View>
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
