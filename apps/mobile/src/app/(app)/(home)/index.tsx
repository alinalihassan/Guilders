import { router } from "expo-router";
import { Stack } from "expo-router/stack";
import { type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { BalanceCard } from "@/components/balance-card";
import { PaceChart, Ring } from "@/components/charts";
import { CategoryIcon, RecurringLogo } from "@/components/logos";
import { Money } from "@/components/money";
import { PaceNote } from "@/components/pace-note";
import { RowsSkeleton, Skeleton } from "@/components/skeleton";
import { SymbolView } from "@/components/symbol";
import { hideAmountsButton, settingsButton } from "@/components/toolbar-buttons";
import { TransactionRows } from "@/components/transaction-list";
import { Button, Card, Divider, Note, Screen, SectionLink } from "@/components/ui";
import { useRefresh } from "@/hooks/use-refresh";
import { type AccountGroupKey, groupAccounts } from "@/lib/account-groups";
import { budgetState } from "@/lib/budgets";
import { formatDay, formatMonth, monthRange, presetRange, today, toDay } from "@/lib/date-range";
import { showTransactions } from "@/lib/navigate";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import {
  useBudgets,
  useCashFlow,
  useRecurring,
  useReviewCount,
  useSpendingPace,
} from "@/lib/queries/useInsights";
import { useMerchants } from "@/lib/queries/useMerchants";
import { useRates } from "@/lib/queries/useRates";
import { NO_CATEGORY, useTransactionSearch } from "@/lib/queries/useTransactions";
import { useUser } from "@/lib/queries/useUser";
import { daysUntil, expectedIncome, renewingSoon } from "@/lib/recurring";
import { usePref } from "@/stores/prefs";
import { chartColors, colors, GROUP_COLORS } from "@/theme/colors";

export default function Home() {
  const { data: accounts, isLoading } = useAccounts();
  const { data: recent } = useTransactionSearch({}, { limit: 6 });
  const { data: reviewCount = 0 } = useReviewCount();
  const amountsHidden = usePref("amountsHidden");
  const refresh = useRefresh();
  const hasAccounts = (accounts?.length ?? 0) > 0;

  return (
    <>
      <Stack.Toolbar placement="right" tintColor={colors.label}>
        {hideAmountsButton(amountsHidden)}
        {settingsButton()}
      </Stack.Toolbar>
      <Screen {...refresh}>
        {isLoading ? (
          <Skeleton height={380} radius={16} />
        ) : hasAccounts ? (
          <NetWorth />
        ) : (
          <Welcome />
        )}
        {recent?.total ? <ThisMonth /> : null}
        {reviewCount > 0 ? <ToReview count={reviewCount} /> : null}
        {recent?.total ? (
          <>
            <ComingUp />
            <View style={{ gap: 8 }}>
              <Heading
                title="Latest"
                action={<SectionLink label="See All" onPress={() => showTransactions()} />}
              />
              <Card>
                <TransactionRows items={recent.items} />
              </Card>
            </View>
          </>
        ) : null}
      </Screen>
    </>
  );
}

/** What a part of the page is called, with a way to see more of it. */
function Heading({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "baseline",
        justifyContent: "space-between",
        paddingHorizontal: 4,
        gap: 12,
      }}
    >
      <Text style={{ fontSize: 20, fontWeight: "700", color: colors.label, flexShrink: 1 }}>
        {title}
      </Text>
      {action}
    </View>
  );
}

/** A row of tiles that scrolls sideways, past the edges of the page. */
function Shelf({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -16 }}
      contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
    >
      {children}
    </ScrollView>
  );
}

/** The first few that need a category, and the way to go through them one by one. */
function ToReview({ count }: { count: number }) {
  const { data } = useTransactionSearch({ review: true }, { limit: 3 });
  return (
    <View style={{ gap: 8 }}>
      <Heading
        title="To Review"
        action={
          <SectionLink
            label={`All ${count.toLocaleString()}`}
            onPress={() => showTransactions({ review: true })}
          />
        }
      />
      <Card>
        {data ? <TransactionRows items={data.items} /> : <RowsSkeleton rows={Math.min(count, 3)} />}
        <View style={{ padding: 12, paddingTop: 6 }}>
          <Pressable
            testID="review"
            accessibilityRole="button"
            onPress={() => router.push("/review")}
            style={({ pressed }) => ({
              height: 44,
              borderRadius: 22,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.fill,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text style={{ fontSize: 16, fontWeight: "600", color: colors.label }}>
              {count === 1 ? "Give It a Category" : "Sort Them Out"}
            </Text>
          </Pressable>
        </View>
      </Card>
    </View>
  );
}

function Welcome() {
  return (
    <Card style={{ padding: 24, gap: 12, alignItems: "center" }}>
      <SymbolView name="building.columns" size={44} tintColor={colors.secondaryLabel as string} />
      <Text style={{ fontSize: 22, fontWeight: "700", color: colors.label, textAlign: "center" }}>
        Welcome to Guilders
      </Text>
      <Note style={{ textAlign: "center", fontSize: 16, lineHeight: 22 }}>
        Add what you own and what you owe: bank accounts, investments, a house, a car, a loan.
      </Note>
      <Button
        testID="add-first-account"
        title="Add an Account"
        onPress={() => router.push("/account/new")}
        style={{ alignSelf: "stretch", marginTop: 8 }}
      />
    </Card>
  );
}

function NetWorth() {
  const { data: accounts } = useAccounts();
  const { data: rates } = useRates();
  const { data: user } = useUser();
  const currency = user?.currency ?? "EUR";
  const groups = groupAccounts(accounts, rates, currency);
  const ready = accounts && rates && user;

  return (
    <BalanceCard
      hero
      value={ready ? groups.reduce((sum, group) => sum + group.total, 0) : undefined}
      currency={currency}
      caption="Net worth"
    >
      <View style={{ flexDirection: "row", gap: 10, paddingTop: 4 }}>
        {groups.map((group) => (
          <Pressable
            key={group.key}
            accessibilityRole="button"
            onPress={() => router.navigate("/(app)/(accounts)")}
            style={{ flex: 1 }}
          >
            <Card style={{ padding: 12, gap: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: GROUP_COLORS[group.key as AccountGroupKey],
                  }}
                />
                <Text numberOfLines={1} style={{ fontSize: 13, color: colors.secondaryLabel }}>
                  {group.label}
                </Text>
              </View>
              <Money
                value={group.total}
                currency={currency}
                cents={false}
                adjustsFontSizeToFit
                numberOfLines={1}
                style={{ fontSize: 17, fontWeight: "600" }}
              />
            </Card>
          </Pressable>
        ))}
      </View>
    </BalanceCard>
  );
}

/** One figure of the month, under what it is. */
function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={{ fontSize: 13, color: colors.secondaryLabel }}>{label}</Text>
      {children}
    </View>
  );
}

/** Where this month stands. Falls back to the latest month that has transactions. */
function ThisMonth() {
  const year = useCashFlow(presetRange("12-months"));
  const thisMonth = today().slice(0, 7);
  const month = year.data?.months.findLast((item) => item.income || item.spending)?.month;
  const { data } = useCashFlow(month ? monthRange(month) : undefined);
  const { data: pace } = useSpendingPace(month);
  const { data: recurring } = useRecurring();

  if (year.isLoading || (month && !data)) return <Skeleton height={260} radius={16} />;
  if (!month || !data) return null;

  const kept = data.income - data.spending;
  const isNow = month === thisMonth;
  const coming = isNow ? expectedIncome(recurring ?? []) : null;
  const figure = { fontSize: 17, fontWeight: "600" } as const;

  return (
    <>
      <View style={{ gap: 8 }}>
        <Heading
          title={isNow ? "This Month" : formatMonth(month)}
          action={
            <SectionLink label="Insights" onPress={() => router.navigate("/(app)/(insights)")} />
          }
        />
        <Card>
          <View style={{ padding: 16, gap: 2 }}>
            <Text style={{ fontSize: 15, fontWeight: "500", color: colors.secondaryLabel }}>
              Spent
            </Text>
            <Money
              value={data.spending}
              currency={data.currency}
              cents={false}
              style={{ fontSize: 34, lineHeight: 40, fontWeight: "700", letterSpacing: -0.8 }}
            />
            {pace && data.spending > 0 ? (
              <>
                <PaceNote pace={pace} month={month} />
                <View style={{ marginTop: 12 }}>
                  <PaceChart pace={pace} month={month} height={110} />
                </View>
              </>
            ) : null}
          </View>
          <Divider />
          <View style={{ flexDirection: "row", padding: 16, gap: 12 }}>
            <Figure label="Came in">
              <Money value={data.income} currency={data.currency} cents={false} style={figure} />
            </Figure>
            <Figure label={kept >= 0 ? "Kept" : "Short"}>
              <Money
                value={Math.abs(kept)}
                currency={data.currency}
                cents={false}
                style={[figure, { color: kept >= 0 ? colors.positive : colors.destructive }]}
              />
            </Figure>
            {coming && coming.amount > 0 ? (
              <Figure
                label={
                  coming.days.length === 1 ? `Due ${formatDay(coming.days[0]!)}` : "Still expected"
                }
              >
                <Money
                  value={coming.amount}
                  currency={data.currency}
                  cents={false}
                  style={figure}
                />
              </Figure>
            ) : null}
          </View>
        </Card>
      </View>
      <Categories month={month} spent={data.spending_categories} currency={data.currency} />
    </>
  );
}

/** Every category that money went to, side by side. One with a budget shows how much is left. */
function Categories({
  month,
  spent,
  currency,
}: {
  month: string;
  spent: { id: number | null; amount: number }[];
  currency: string;
}) {
  const { data: budgets } = useBudgets(month);
  const { data: categories } = useCategories();
  const palette = chartColors();
  const range = monthRange(month);
  const showBudgets = () =>
    router.navigate({ pathname: "/(app)/(insights)", params: { view: "budgets" } });
  const budgeted = budgets?.budgets ?? [];
  const others = spent
    .filter((item) => item.amount > 0)
    .filter((item) => !budgeted.some((budget) => budget.category_id === item.id));
  if (!budgeted.length && !others.length) return null;

  const tile = { width: 116, padding: 12, gap: 10, alignItems: "center" } as const;
  const name = (text: string) => (
    <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: "600", color: colors.label }}>
      {text}
    </Text>
  );
  const amount = (value: number, word: string, alarming = false) => {
    const color = alarming ? colors.destructive : colors.secondaryLabel;
    return (
      <Text numberOfLines={1} style={{ fontSize: 13, color }}>
        <Money
          value={Math.abs(value)}
          currency={currency}
          cents={false}
          style={{ fontSize: 13, color }}
        />{" "}
        {word}
      </Text>
    );
  };
  const words = { alignItems: "center", gap: 1, alignSelf: "stretch" } as const;

  return (
    <View style={{ gap: 8 }}>
      <Heading title="Categories" action={<SectionLink label="Budgets" onPress={showBudgets} />} />
      <Shelf>
        {budgets && budgeted.length > 1 ? (
          <Pressable accessibilityRole="button" onPress={showBudgets}>
            <Card style={tile}>
              <Ring
                ratio={budgets.total.budget > 0 ? budgets.total.spent / budgets.total.budget : 1}
                color={budgets.total.spent > budgets.total.budget ? palette.over : palette.ink}
              >
                <SymbolView name="chart.pie" size={20} tintColor={colors.label as string} />
              </Ring>
              <View style={words}>
                {name("All Budgets")}
                {amount(
                  budgets.total.budget - budgets.total.spent,
                  budgets.total.spent > budgets.total.budget ? "over" : "left",
                  budgets.total.spent > budgets.total.budget,
                )}
              </View>
            </Card>
          </Pressable>
        ) : null}
        {budgeted.map((item) => {
          const category = categories?.find((candidate) => candidate.id === item.category_id);
          const state = budgetState(item);
          return (
            <Pressable
              key={item.category_id}
              accessibilityRole="button"
              onPress={() => showTransactions({ ...range, category: item.category_id })}
            >
              <Card style={tile}>
                <Ring
                  ratio={item.budget > 0 ? item.spent / item.budget : 1}
                  color={
                    state.status === "over"
                      ? palette.over
                      : state.status === "short"
                        ? (colors.attention as string)
                        : (category?.color ?? undefined)
                  }
                >
                  <CategoryIcon category={category} size={22} bare />
                </Ring>
                <View style={words}>
                  {name(category?.name ?? "Budget")}
                  {amount(state.left, state.left < 0 ? "over" : "left", state.left < 0)}
                </View>
              </Card>
            </Pressable>
          );
        })}
        {others.map((item) => {
          const category = categories?.find((candidate) => candidate.id === item.id);
          return (
            <Pressable
              key={item.id ?? "none"}
              accessibilityRole="button"
              onPress={() => showTransactions({ ...range, category: item.id ?? NO_CATEGORY })}
            >
              <Card style={tile}>
                <View style={{ height: 56, justifyContent: "center" }}>
                  <CategoryIcon category={category} size={46} />
                </View>
                <View style={words}>
                  {name(category?.name ?? "No category")}
                  {amount(item.amount, "spent")}
                </View>
              </Card>
            </Pressable>
          );
        })}
      </Shelf>
    </View>
  );
}

function ComingUp() {
  const { data: recurring, isLoading } = useRecurring();
  const { data: merchants } = useMerchants();
  const { data: categories } = useCategories();
  const limit = new Date();
  limit.setDate(limit.getDate() + 31);
  // A yearly one always gets a place, because it's easily forgotten.
  const renewing = renewingSoon(recurring ?? []).slice(0, 2);
  const upcoming = (recurring ?? [])
    .filter((item) => !renewing.includes(item))
    .filter((item) => item.next_date >= today() && item.next_date <= toDay(limit))
    .toSorted((a, b) => a.next_date.localeCompare(b.next_date))
    .slice(0, 8 - renewing.length);
  const items = [...renewing, ...upcoming];
  if (!isLoading && items.length === 0) return null;

  return (
    <View style={{ gap: 8 }}>
      <Heading
        title="Coming Up"
        action={
          <SectionLink
            label="Recurring"
            onPress={() =>
              router.navigate({ pathname: "/(app)/(insights)", params: { view: "recurring" } })
            }
          />
        }
      />
      {isLoading ? (
        <Skeleton height={132} radius={16} />
      ) : (
        <Shelf>
          {items.map((item) => {
            const merchant = merchants?.find((candidate) => candidate.id === item.merchant_id);
            const category = categories?.find((candidate) => candidate.id === item.category_id);
            return (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                onPress={() =>
                  router.push({ pathname: "/recurring/[key]", params: { key: item.key } })
                }
              >
                <Card style={{ width: 148, padding: 12, gap: 10 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <RecurringLogo merchant={merchant} category={category} size={32} />
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "600",
                        color: renewing.includes(item) ? colors.attention : colors.secondaryLabel,
                      }}
                    >
                      {renewing.includes(item) ? "Yearly" : formatDay(item.next_date)}
                    </Text>
                  </View>
                  <View style={{ gap: 1 }}>
                    <Text
                      numberOfLines={1}
                      style={{ fontSize: 15, fontWeight: "600", color: colors.label }}
                    >
                      {merchant?.name ?? "Payment"}
                    </Text>
                    <Text numberOfLines={1} style={{ fontSize: 13, color: colors.secondaryLabel }}>
                      {daysUntil(item.next_date)}
                    </Text>
                  </View>
                  <Money
                    value={item.last_amount}
                    currency={item.currency}
                    signed
                    style={{ fontSize: 17, fontWeight: "600" }}
                  />
                </Card>
              </Pressable>
            );
          })}
        </Shelf>
      )}
    </View>
  );
}
