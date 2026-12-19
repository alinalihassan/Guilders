import type { ListedTransaction } from "@guilders/api/types";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { Stack } from "expo-router/stack";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  Text,
  View,
} from "react-native";
import Animated, {
  LinearTransition,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
  ZoomIn,
  ZoomOut,
} from "react-native-reanimated";

import { EmptyState } from "@/components/empty-state";
import { Money } from "@/components/money";
import { RowsSkeleton } from "@/components/skeleton";
import { SymbolView } from "@/components/symbol";
import { settingsButton } from "@/components/toolbar-buttons";
import {
  DayHeader,
  dayOf,
  TransactionRow,
  useTransactionNames,
} from "@/components/transaction-list";
import { Card, Divider } from "@/components/ui";
import { useRefresh } from "@/hooks/use-refresh";
import { presetRange, RANGE_PRESETS, rangeLabel } from "@/lib/date-range";
import { toolbarIcon } from "@/lib/icons";
import { pick } from "@/lib/picker";
import { accountOptions, pickCategory } from "@/lib/pickers";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import { useReviewCount } from "@/lib/queries/useInsights";
import { useMerchants } from "@/lib/queries/useMerchants";
import {
  NO_CATEGORY,
  type TransactionFilters,
  useTransactionFeed,
} from "@/lib/queries/useTransactions";
import { colors, RADIUS } from "@/theme/colors";

const TYPES = [
  { value: undefined, label: "Everything" },
  { value: "spending", label: "Spending" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfers" },
  { value: "refund", label: "Refunds" },
] as const;

type Params = Partial<Record<keyof TransactionFilters | "at", string>>;

function fromParams(params: Params): TransactionFilters {
  const number = (text?: string) => (text != null && text !== "" ? Number(text) : undefined);
  return {
    from: params.from || undefined,
    to: params.to || undefined,
    account: number(params.account),
    category: number(params.category),
    merchant: number(params.merchant),
    type: TYPES.find((type) => type.value === params.type)?.value,
    review: params.review === "true" || undefined,
  };
}

function useSettled<T>(value: T, ms = 250): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

export default function Transactions() {
  const params = useLocalSearchParams<Params>();
  const [filters, setFilters] = useState<TransactionFilters>(() => fromParams(params));
  const [seen, setSeen] = useState(params.at);
  // Another screen asked to see something: its filters replace what was set here.
  if (params.at !== seen) {
    setSeen(params.at);
    setFilters(fromParams(params));
  }
  const [search, setSearch] = useState("");
  const q = useSettled(search.trim());
  const feed = useTransactionFeed({ ...filters, q: q || undefined });
  const names = useTransactionNames();
  const refresh = useRefresh();
  const { data: accounts } = useAccounts();

  const items = feed.data?.pages.flatMap((page) => page.items) ?? [];
  const summary = feed.data?.pages[0];
  const sections = [...Map.groupBy(items, dayOf)].map(([day, data]) => ({ day, data }));
  const filtered = Object.values(filters).some((value) => value != null) || q !== "";
  const set = (change: TransactionFilters) => setFilters((now) => ({ ...now, ...change }));

  return (
    <>
      <Stack.Screen
        options={{
          headerSearchBarOptions: {
            placeholder: "Search",
            hideWhenScrolling: true,
            ...(Platform.OS === "android"
              ? {
                  headerIconColor: colors.label as string,
                  textColor: colors.label as string,
                  hintTextColor: colors.secondaryLabel as string,
                }
              : null),
            onChangeText: (event) => setSearch(event.nativeEvent.text),
            onCancelButtonPress: () => setSearch(""),
            onClose: () => setSearch(""),
          },
        }}
      />
      <Stack.Toolbar placement="right" tintColor={colors.label}>
        <Stack.Toolbar.Button
          icon={toolbarIcon("plus")}
          accessibilityLabel="Add transaction"
          onPress={() =>
            router.push({
              pathname: "/transaction/new",
              params: filters.account ? { account: filters.account } : {},
            })
          }
        />
        {settingsButton()}
      </Stack.Toolbar>
      <SectionList<ListedTransaction, { day: string; data: ListedTransaction[] }>
        sections={sections}
        keyExtractor={(item) => String(item.id)}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        style={{ flex: 1, backgroundColor: colors.groupedBackground }}
        contentContainerStyle={{ paddingBottom: 40, flexGrow: 1 }}
        refreshControl={<RefreshControl {...refresh} />}
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
        }}
        ListHeaderComponent={
          <View>
            <Filters
              filters={filters}
              set={set}
              clear={filtered ? () => setFilters({}) : undefined}
            />
            {summary && summary.total > 0 ? <Summary summary={summary} /> : null}
          </View>
        }
        ListEmptyComponent={
          feed.isLoading ? (
            <Card style={{ margin: 16 }}>
              <RowsSkeleton rows={8} />
            </Card>
          ) : feed.isError ? (
            <EmptyState
              symbol="wifi.slash"
              title="Couldn't load transactions"
              message={feed.error.message}
              action={{ label: "Try Again", onPress: () => void feed.refetch() }}
            />
          ) : filtered ? (
            <EmptyState
              symbol="magnifyingglass"
              title="Nothing matches"
              message="Try other words or fewer filters."
              action={{ label: "Show Everything", onPress: () => setFilters({}) }}
            />
          ) : (
            <EmptyState
              symbol="tray"
              title="No transactions yet"
              message={
                accounts?.length
                  ? "Add what you spend and earn, or import a statement on the web dashboard."
                  : "Add an account first, then what goes in and out of it."
              }
              action={
                accounts?.length
                  ? { label: "Add a Transaction", onPress: () => router.push("/transaction/new") }
                  : { label: "Add an Account", onPress: () => router.push("/account/new") }
              }
            />
          )
        }
        renderSectionHeader={({ section }) => <DayHeader day={section.day} />}
        renderItem={({ item, index, section }) => {
          const first = index === 0;
          const last = index === section.data.length - 1;
          return (
            <View
              style={{
                marginHorizontal: 16,
                overflow: "hidden",
                backgroundColor: colors.groupedCard,
                borderCurve: "continuous",
                borderTopLeftRadius: first ? RADIUS : 0,
                borderTopRightRadius: first ? RADIUS : 0,
                borderBottomLeftRadius: last ? RADIUS : 0,
                borderBottomRightRadius: last ? RADIUS : 0,
              }}
            >
              {first ? null : <Divider inset={64} />}
              <TransactionRow item={item} names={names} />
            </View>
          );
        }}
        ListFooterComponent={
          feed.isFetchingNextPage ? <ActivityIndicator style={{ padding: 20 }} /> : undefined
        }
      />
    </>
  );
}

/** A filter. It fills in when it is set, gives a little under the finger, and makes room for its neighbours. */
function Chip({
  label,
  active,
  onPress,
  testID,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const pressed = useSharedValue(0);
  const filled = useDerivedValue(() => withTiming(active ? 1 : 0, { duration: 180 }));
  const shape = useAnimatedStyle(() => ({
    transform: [{ scale: withSpring(pressed.value ? 0.94 : 1, { damping: 18, stiffness: 320 }) }],
  }));
  const fill = useAnimatedStyle(() => ({ opacity: filled.value }));
  return (
    <Animated.View layout={LinearTransition.duration(220)} style={shape}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        onPressIn={() => (pressed.value = 1)}
        onPressOut={() => (pressed.value = 0)}
        onPress={() => {
          void Haptics.selectionAsync();
          onPress();
        }}
        style={{
          height: 34,
          paddingHorizontal: 14,
          borderRadius: 17,
          justifyContent: "center",
          overflow: "hidden",
          backgroundColor: colors.groupedCard,
        }}
      >
        <Animated.View
          style={[
            { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
            { backgroundColor: colors.accent },
            fill,
          ]}
        />
        <Text
          numberOfLines={1}
          style={{
            fontSize: 15,
            fontWeight: "500",
            color: active ? colors.onAccent : colors.label,
            maxWidth: 180,
          }}
        >
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

/** What the transactions on screen come to. */
function Summary({
  summary,
}: {
  summary: { total: number; spending: number; income: number; currency: string };
}) {
  const figure = { fontSize: 17, fontWeight: "600", color: colors.label } as const;
  const label = { fontSize: 13, color: colors.secondaryLabel } as const;
  return (
    <Animated.View
      layout={LinearTransition.duration(220)}
      style={{
        flexDirection: "row",
        gap: 12,
        paddingHorizontal: 20,
        paddingTop: 6,
        paddingBottom: 2,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={label}>Spent</Text>
        <Money value={summary.spending} currency={summary.currency} cents={false} style={figure} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={label}>Came in</Text>
        <Money value={summary.income} currency={summary.currency} cents={false} style={figure} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={label}>{summary.total === 1 ? "Transaction" : "Transactions"}</Text>
        <Text style={[figure, { fontVariant: ["tabular-nums"] }]}>
          {summary.total.toLocaleString()}
        </Text>
      </View>
    </Animated.View>
  );
}

function Filters({
  filters,
  set,
  clear,
}: {
  filters: TransactionFilters;
  set: (change: TransactionFilters) => void;
  clear?: () => void;
}) {
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const { data: merchants } = useMerchants();
  const { data: reviewCount = 0 } = useReviewCount();
  const account = accounts?.find((item) => item.id === filters.account);
  const category = categories?.find((item) => item.id === filters.category);
  const merchant = merchants?.find((item) => item.id === filters.merchant);
  const type = TYPES.find((item) => item.value === filters.type);
  const hasRange = filters.from != null || filters.to != null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}
    >
      {clear ? (
        <Animated.View
          entering={ZoomIn.duration(180)}
          exiting={ZoomOut.duration(140)}
          layout={LinearTransition.duration(220)}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear filters"
            testID="clear-filters"
            onPress={() => {
              void Haptics.selectionAsync();
              clear();
            }}
            style={({ pressed }) => ({
              width: 34,
              height: 34,
              borderRadius: 17,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.fill,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <SymbolView
              name="xmark"
              size={13}
              weight="semibold"
              tintColor={colors.label as string}
            />
          </Pressable>
        </Animated.View>
      ) : null}
      {reviewCount > 0 || filters.review ? (
        <Chip
          testID="filter-review"
          label={`To review${reviewCount ? ` ${reviewCount.toLocaleString()}` : ""}`}
          active={!!filters.review}
          onPress={() => set({ review: filters.review ? undefined : true })}
        />
      ) : null}
      {merchant ? (
        <Chip label={merchant.name} active onPress={() => set({ merchant: undefined })} />
      ) : null}
      <Chip
        testID="filter-type"
        label={filters.type ? (type?.label ?? "Type") : "Type"}
        active={!!filters.type}
        onPress={() =>
          pick({
            title: "Type",
            value: filters.type,
            options: TYPES.map((item) => ({ value: item.value, label: item.label })),
            onSelect: (value) => set({ type: value }),
          })
        }
      />
      <Chip
        testID="filter-period"
        label={hasRange ? rangeLabel(filters) : "Period"}
        active={hasRange}
        onPress={() =>
          pick<string | null>({
            title: "Period",
            value: hasRange
              ? (RANGE_PRESETS.find(({ value }) => {
                  const range = presetRange(value);
                  return range.from === filters.from && range.to === filters.to;
                })?.value ?? "custom")
              : null,
            options: [
              { value: null, label: "All time" },
              ...RANGE_PRESETS.map((preset) => ({ value: preset.value, label: preset.label })),
            ],
            onSelect: (value) => {
              const preset = RANGE_PRESETS.find((item) => item.value === value);
              set(preset ? presetRange(preset.value) : { from: undefined, to: undefined });
            },
          })
        }
      />
      <Chip
        testID="filter-account"
        label={account?.name ?? "Account"}
        active={filters.account != null}
        onPress={() =>
          pick<number | null>({
            title: "Account",
            value: filters.account ?? null,
            searchable: (accounts?.length ?? 0) > 8,
            options: [{ value: null, label: "All accounts" }, ...accountOptions(accounts)],
            onSelect: (value) => set({ account: value ?? undefined }),
          })
        }
      />
      <Chip
        testID="filter-category"
        label={filters.category === NO_CATEGORY ? "No category" : (category?.name ?? "Category")}
        active={filters.category != null}
        onPress={() =>
          pickCategory({
            categories,
            value: filters.category ?? null,
            none: "All categories",
            onSelect: (value) => set({ category: value ?? undefined }),
          })
        }
      />
    </ScrollView>
  );
}
