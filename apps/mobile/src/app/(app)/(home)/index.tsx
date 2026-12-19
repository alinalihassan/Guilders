import { router } from "expo-router";
import { Stack } from "expo-router/stack";
import { Pressable, Text, View } from "react-native";

import { BalanceCard } from "@/components/balance-card";
import { Bar, PaceChart } from "@/components/charts";
import { CategoryIcon, RecurringLogo } from "@/components/logos";
import { Money } from "@/components/money";
import { PaceNote } from "@/components/pace-note";
import { RowsSkeleton, Skeleton } from "@/components/skeleton";
import { SymbolView } from "@/components/symbol";
import { TransactionRows } from "@/components/transaction-list";
import { Button, Card, Note, Row, Screen, Section, SectionLink } from "@/components/ui";
import { useRefresh } from "@/hooks/use-refresh";
import { type AccountGroupKey, groupAccounts } from "@/lib/account-groups";
import { budgetState, monthProgress } from "@/lib/budgets";
import { formatDay, formatMonth, monthRange, presetRange, today, toDay } from "@/lib/date-range";
import { toolbarIcon } from "@/lib/icons";
import { formatPercent } from "@/lib/money";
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
import { setPref, usePref } from "@/stores/prefs";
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
        <Stack.Toolbar.Button
          icon={toolbarIcon(amountsHidden ? "eye.slash" : "eye")}
          accessibilityLabel={amountsHidden ? "Show amounts" : "Hide amounts"}
          onPress={() => setPref("amountsHidden", !amountsHidden)}
        />
        <Stack.Toolbar.Button
          icon={toolbarIcon("gearshape")}
          accessibilityLabel="Settings"
          onPress={() => router.push("/settings")}
        />
      </Stack.Toolbar>
      <Screen {...refresh}>
        {isLoading ? (
          <Skeleton height={320} radius={16} />
        ) : hasAccounts ? (
          <NetWorth />
        ) : (
          <Welcome />
        )}
        {reviewCount > 0 ? <ToReview count={reviewCount} /> : null}
        {recent?.total ? (
          <>
            <ThisMonth />
            <ComingUp />
            <Section
              title="Latest"
              action={<SectionLink label="See All" onPress={() => showTransactions()} />}
            >
              <TransactionRows items={recent.items} />
            </Section>
          </>
        ) : null}
      </Screen>
    </>
  );
}

/** The first few that need a category, and the way to go through them one by one. */
function ToReview({ count }: { count: number }) {
  const { data } = useTransactionSearch({ review: true }, { limit: 3 });
  return (
    <Section
      title="To Review"
      inset={64}
      action={
        <SectionLink
          label={`All ${count.toLocaleString()}`}
          onPress={() => showTransactions({ review: true })}
        />
      }
    >
      {data ? <TransactionRows items={data.items} /> : <RowsSkeleton rows={Math.min(count, 3)} />}
      <View style={{ padding: 12, paddingTop: 6 }}>
        <Button
          testID="review"
          title={count === 1 ? "Give It a Category" : "Sort Them Out"}
          variant="primary"
          onPress={() => router.push("/review")}
        />
      </View>
    </Section>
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
  const owned = groups.reduce((sum, group) => sum + Math.max(group.total, 0), 0);
  const ready = accounts && rates && user;

  return (
    <BalanceCard
      value={ready ? groups.reduce((sum, group) => sum + group.total, 0) : undefined}
      currency={currency}
      caption="Net worth"
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 14, paddingTop: 4 }}>
        {groups.map((group) => (
          <Pressable
            key={group.key}
            accessibilityRole="button"
            onPress={() => router.navigate("/(app)/(accounts)")}
            style={{ width: "50%", gap: 2 }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: GROUP_COLORS[group.key as AccountGroupKey],
                }}
              />
              <Text style={{ fontSize: 14, color: colors.secondaryLabel }}>{group.label}</Text>
            </View>
            <Money
              value={group.total}
              currency={currency}
              cents={false}
              style={{ fontSize: 17, fontWeight: "600" }}
            />
            {owned > 0 && group.total > 0 ? (
              <Text style={{ fontSize: 12, color: colors.secondaryLabel }}>
                {formatPercent(group.total / owned)} of what you own
              </Text>
            ) : null}
          </Pressable>
        ))}
      </View>
    </BalanceCard>
  );
}

/** Where this month stands. Falls back to the latest month that has transactions. */
function ThisMonth() {
  const year = useCashFlow(presetRange("12-months"));
  const thisMonth = today().slice(0, 7);
  const month = year.data?.months.findLast((item) => item.income || item.spending)?.month;
  const { data } = useCashFlow(month ? monthRange(month) : undefined);
  const { data: pace } = useSpendingPace(month);
  const { data: budgets } = useBudgets(month);
  const { data: categories } = useCategories();
  const { data: recurring } = useRecurring();
  const palette = chartColors();

  if (year.isLoading || (month && !data)) return <Skeleton height={220} radius={16} />;
  if (!month || !data) return null;

  const kept = data.income - data.spending;
  const top = data.spending_categories.filter((item) => item.amount > 0).slice(0, 4);
  const largest = top[0]?.amount ?? 1;
  const range = monthRange(month);
  const isNow = month === thisMonth;
  const coming = isNow ? expectedIncome(recurring ?? []) : null;
  const gone = monthProgress(month).gone;
  const headline = { fontSize: 22, fontWeight: "700", color: colors.label } as const;

  return (
    <View style={{ gap: 8 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "baseline",
          justifyContent: "space-between",
          paddingHorizontal: 16,
        }}
      >
        <Text style={{ fontSize: 20, fontWeight: "700", color: colors.label }}>
          {isNow ? "This Month" : formatMonth(month)}
        </Text>
        <SectionLink label="Insights" onPress={() => router.navigate("/(app)/(insights)")} />
      </View>
      <Card>
        <View style={{ padding: 16, gap: 6 }}>
          <Text style={headline}>
            {kept >= 0 ? "You kept " : ""}
            <Money value={Math.abs(kept)} currency={data.currency} cents="auto" style={headline} />
            {kept >= 0 ? "" : " more went out than came in"}
          </Text>
          <Note>
            {data.income > 0 ? (
              <>
                <Money
                  value={data.income}
                  currency={data.currency}
                  cents="auto"
                  style={{ color: colors.secondaryLabel }}
                />{" "}
                in
              </>
            ) : (
              `Nothing came in${coming?.amount ? " yet" : ""}`
            )}
            ,{" "}
            <Money
              value={data.spending}
              currency={data.currency}
              cents="auto"
              style={{ color: colors.secondaryLabel }}
            />{" "}
            out
            {coming && coming.amount > 0 ? (
              <>
                .{" "}
                <Money
                  value={coming.amount}
                  currency={data.currency}
                  cents="auto"
                  style={{ color: colors.secondaryLabel }}
                />{" "}
                is expected{" "}
                {coming.days.length === 1 ? `on ${formatDay(coming.days[0]!)}` : "before it ends"}.
              </>
            ) : null}
          </Note>
          {pace && data.spending > 0 ? (
            <View style={{ marginTop: 10, gap: 6 }}>
              <PaceChart pace={pace} />
              <PaceNote pace={pace} month={month!} />
            </View>
          ) : null}
        </View>
        {budgets && budgets.budgets.length > 1 ? (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.navigate({ pathname: "/(app)/(insights)", params: { view: "budgets" } })
            }
            style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 10, gap: 8 }}
          >
            <Text style={{ fontSize: 16, color: colors.secondaryLabel }}>
              <Money
                value={Math.abs(budgets.total.budget - budgets.total.spent)}
                currency={budgets.currency}
                cents={false}
                style={{
                  fontSize: 16,
                  fontWeight: "600",
                  color:
                    budgets.total.spent > budgets.total.budget ? colors.destructive : colors.label,
                }}
              />{" "}
              {budgets.total.spent > budgets.total.budget ? "over" : "left of"}{" "}
              <Money
                value={budgets.total.budget}
                currency={budgets.currency}
                cents={false}
                style={{ fontSize: 16, color: colors.secondaryLabel }}
              />{" "}
              budgeted
            </Text>
            <Bar
              ratio={budgets.total.budget > 0 ? budgets.total.spent / budgets.total.budget : 1}
              marker={isNow ? gone : undefined}
              color={budgets.total.spent > budgets.total.budget ? palette.over : undefined}
            />
          </Pressable>
        ) : null}
        {budgets?.budgets.length
          ? budgets.budgets.slice(0, 5).map((item) => {
              const category = categories?.find((candidate) => candidate.id === item.category_id);
              const { left, status } = budgetState(item);
              return (
                <Pressable
                  key={item.category_id}
                  accessibilityRole="button"
                  onPress={() => showTransactions({ ...range, category: item.category_id })}
                  style={{
                    flexDirection: "row",
                    gap: 12,
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                  }}
                >
                  <CategoryIcon category={category} />
                  <View style={{ flex: 1, gap: 7, justifyContent: "center" }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                      <Text
                        numberOfLines={1}
                        style={{ fontSize: 16, color: colors.label, flex: 1 }}
                      >
                        {category?.name}
                      </Text>
                      <Text style={{ fontSize: 15, color: colors.secondaryLabel }}>
                        <Money
                          value={Math.abs(left)}
                          currency={budgets.currency}
                          cents={false}
                          style={{ fontSize: 15 }}
                        />{" "}
                        <Text style={left < 0 ? { color: colors.destructive } : null}>
                          {left < 0 ? "over" : "left"}
                        </Text>
                      </Text>
                    </View>
                    <Bar
                      ratio={item.budget > 0 ? item.spent / item.budget : 1}
                      marker={isNow ? gone : undefined}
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
            })
          : top.map((item) => {
              const category = categories?.find((candidate) => candidate.id === item.id);
              return (
                <Pressable
                  key={item.id ?? "none"}
                  accessibilityRole="button"
                  onPress={() => showTransactions({ ...range, category: item.id ?? NO_CATEGORY })}
                  style={{
                    flexDirection: "row",
                    gap: 12,
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                  }}
                >
                  <CategoryIcon category={category} />
                  <View style={{ flex: 1, gap: 7, justifyContent: "center" }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                      <Text
                        numberOfLines={1}
                        style={{ fontSize: 16, color: colors.label, flex: 1 }}
                      >
                        {category?.name ?? "No category"}
                      </Text>
                      <Money
                        value={item.amount}
                        currency={data.currency}
                        cents="auto"
                        style={{ fontSize: 15 }}
                      />
                    </View>
                    <Bar ratio={item.amount / largest} color={palette.spending} />
                  </View>
                </Pressable>
              );
            })}
        <View style={{ height: 6 }} />
      </Card>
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
    .slice(0, 5 - renewing.length);
  const items = [...renewing, ...upcoming];
  if (!isLoading && items.length === 0) return null;

  return (
    <Section
      title="Coming Up"
      inset={64}
      action={
        <SectionLink
          label="Recurring"
          onPress={() =>
            router.navigate({ pathname: "/(app)/(insights)", params: { view: "recurring" } })
          }
        />
      }
    >
      {isLoading ? (
        <RowsSkeleton rows={3} />
      ) : (
        items.map((item) => {
          const merchant = merchants?.find((candidate) => candidate.id === item.merchant_id);
          const category = categories?.find((candidate) => candidate.id === item.category_id);
          return (
            <Row
              key={item.key}
              title={merchant?.name ?? "Payment"}
              subtitle={`${renewing.includes(item) ? "Yearly, renews " : ""}${formatDay(item.next_date, { weekday: true })}, ${daysUntil(item.next_date)}`}
              leading={<RecurringLogo merchant={merchant} category={category} />}
              trailing={
                <Money
                  value={item.last_amount}
                  currency={item.currency}
                  signed
                  style={{ fontSize: 16, fontWeight: "500" }}
                />
              }
              onPress={() =>
                router.push({ pathname: "/recurring/[key]", params: { key: item.key } })
              }
            />
          );
        })
      )}
    </Section>
  );
}
