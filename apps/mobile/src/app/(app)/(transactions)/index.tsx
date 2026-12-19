import type { ListedTransaction } from "@guilders/api/types";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  SectionList,
  TextInput,
  View,
} from "react-native";
import Animated, { LinearTransition, ZoomIn, ZoomOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TransactionLogo } from "@/components/logos";
import { useMoneyText } from "@/components/money";
import { Fact, Headline, Pill, Press, StatusCover, Top, Words } from "@/components/plain/kit";
import { BAR_ROOM, BOLD, EDGE, usePlain } from "@/components/plain/theme";
import { SymbolView } from "@/components/symbol";
import { dayHeading, dayOf, useTransactionNames } from "@/components/transaction-list";
import { useRefresh } from "@/hooks/use-refresh";
import { presetRange, RANGE_PRESETS, rangeLabel } from "@/lib/date-range";
import { formatTime, isDateOnlyTimestamp } from "@/lib/format-time";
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
import { useUser } from "@/lib/queries/useUser";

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

/** Every payment, or the ones that match. What they come to takes the place of the title. */
export default function ActivityPage() {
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

  const { data: user } = useUser();
  const { top } = useSafeAreaInsets();
  const plain = usePlain();
  const moneyText = useMoneyText();
  const money = (amount: number) =>
    moneyText(amount, summary?.currency ?? user?.currency ?? "EUR", { cents: false });
  // What was asked for, as one figure: spending, or income when there is no spending in it.
  const total = filtered && summary ? summary.spending || summary.income : 0;

  return (
    <View style={{ flex: 1, backgroundColor: plain.page }}>
      <SectionList<ListedTransaction, { day: string; data: ListedTransaction[] }>
        sections={sections}
        keyExtractor={(item) => String(item.id)}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: BAR_ROOM, flexGrow: 1 }}
        refreshControl={<RefreshControl {...refresh} progressViewOffset={top} />}
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
        }}
        ListHeaderComponent={
          <View>
            <Top />
            {/* Never the last answer under the new filters. */}
            <Headline>{feed.isPlaceholderData ? " " : total ? money(total) : "Activity"}</Headline>
            <View style={{ paddingHorizontal: EDGE, height: 28 }}>
              {summary && !feed.isPlaceholderData ? (
                <Words bold quiet size={20} numberOfLines={1}>
                  {`${summary.total.toLocaleString()} ${summary.total === 1 ? "payment" : "payments"}`}
                  {total && summary.spending && summary.income
                    ? `, ${money(summary.income)} came in`
                    : ""}
                </Words>
              ) : null}
            </View>
            <Search value={search} onChange={setSearch} />
            <Filters
              filters={filters}
              set={set}
              clear={filtered ? () => setFilters({}) : undefined}
            />
          </View>
        }
        ListEmptyComponent={
          feed.isLoading ? undefined : (
            <Empty
              title={
                feed.isError
                  ? "That didn't load."
                  : filtered
                    ? "Nothing matches."
                    : "Nothing here yet."
              }
              message={
                feed.isError
                  ? feed.error.message
                  : filtered
                    ? "Try other words or fewer filters."
                    : accounts?.length
                      ? "Add what you spend, or import a statement on the web."
                      : "Add an account first, then what goes in and out of it."
              }
              action={
                feed.isError
                  ? { label: "Try again", onPress: () => void feed.refetch() }
                  : filtered
                    ? {
                        label: "Show everything",
                        onPress: () => {
                          setFilters({});
                          setSearch("");
                        },
                      }
                    : accounts?.length
                      ? { label: "Add a payment", onPress: () => router.push("/transaction/new") }
                      : { label: "Add an account", onPress: () => router.push("/account/new") }
              }
            />
          )
        }
        renderSectionHeader={({ section }) => (
          <Words
            bold
            size={20}
            style={{ paddingHorizontal: EDGE, paddingTop: 28, paddingBottom: 6 }}
          >
            {dayHeading(section.day)}
          </Words>
        )}
        renderItem={({ item }) => <Payment item={item} names={names} />}
        ListFooterComponent={
          feed.isFetchingNextPage ? <ActivityIndicator style={{ padding: 20 }} /> : undefined
        }
      />
      <StatusCover />
    </View>
  );
}

/** One payment: who, what for, how much. */
function Payment({
  item,
  names,
}: {
  item: ListedTransaction;
  names: ReturnType<typeof useTransactionNames>;
}) {
  const plain = usePlain();
  const isTransfer = item.kind === "transfer";
  const other = item.other_account_id != null ? names.accounts.get(item.other_account_id) : null;
  const unsorted = !isTransfer && item.category_id == null;
  const about = isTransfer
    ? other
      ? `${Number(item.amount) < 0 ? "To" : "From"} ${other}`
      : "Transfer"
    : unsorted
      ? "No category"
      : (names.categories.get(item.category_id!) ?? "Category");
  const at = new Date(item.timestamp);
  return (
    <Fact
      testID={`transaction-${item.id}`}
      size={17}
      leading={<TransactionLogo item={item} size={44} disc={plain.soft} />}
      label={item.title}
      // A bank that only says the day gets no time: noon would be made up.
      note={isDateOnlyTimestamp(at) ? about : `${about} · ${formatTime(at, names.timeFormat)}`}
      noteColor={unsorted ? plain.ink : undefined}
      amount={item.amount}
      currency={item.currency}
      cents
      sign
      onPress={() => router.push(`/transaction/${item.id}`)}
    />
  );
}

function Search({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const plain = usePlain();
  return (
    <View
      style={{
        marginTop: 24,
        marginHorizontal: EDGE,
        height: 56,
        borderRadius: 28,
        paddingHorizontal: 20,
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        backgroundColor: plain.soft,
      }}
    >
      <SymbolView name="magnifyingglass" size={18} weight="bold" tintColor={plain.ink} />
      <TextInput
        testID="search"
        value={value}
        onChangeText={onChange}
        placeholder="Search"
        placeholderTextColor={plain.quiet}
        autoCorrect={false}
        selectionColor={plain.ink}
        cursorColor={plain.ink}
        returnKeyType="search"
        clearButtonMode="while-editing"
        style={{ flex: 1, height: 56, fontFamily: BOLD, fontSize: 17, color: plain.ink }}
      />
    </View>
  );
}

function Empty({
  title,
  message,
  action,
}: {
  title: string;
  message: string;
  action: { label: string; onPress: () => void };
}) {
  return (
    <View style={{ paddingHorizontal: EDGE, paddingTop: 48, gap: 12 }}>
      <Words bold size={32}>
        {title}
      </Words>
      <Words quiet size={20} style={{ marginBottom: 16 }}>
        {message}
      </Words>
      <Pill solid title={action.label} onPress={action.onPress} />
    </View>
  );
}

/** A filter. Solid when it is set. */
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
  const plain = usePlain();
  return (
    <Animated.View layout={LinearTransition.duration(220)}>
      <Press
        testID={testID}
        accessibilityState={{ selected: active }}
        scale={0.94}
        onPress={() => {
          void Haptics.selectionAsync();
          onPress();
        }}
      >
        <Animated.View
          style={{
            height: 40,
            borderRadius: 20,
            paddingHorizontal: 16,
            justifyContent: "center",
            backgroundColor: active ? plain.ink : plain.soft,
            transitionProperty: "backgroundColor",
            transitionDuration: 180,
          }}
        >
          <Words
            bold
            size={15}
            numberOfLines={1}
            color={active ? plain.page : plain.ink}
            style={{ maxWidth: 200 }}
          >
            {label}
          </Words>
        </Animated.View>
      </Press>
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
  const plain = usePlain();
  const hasRange = filters.from != null || filters.to != null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: 8, paddingHorizontal: EDGE, paddingTop: 12 }}
    >
      {clear ? (
        <Animated.View
          entering={ZoomIn.duration(180)}
          exiting={ZoomOut.duration(140)}
          layout={LinearTransition.duration(220)}
        >
          <Press
            accessibilityLabel="Clear filters"
            testID="clear-filters"
            scale={0.88}
            onPress={() => {
              void Haptics.selectionAsync();
              clear();
            }}
          >
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: plain.soft,
              }}
            >
              <SymbolView name="xmark" size={14} weight="bold" tintColor={plain.ink} />
            </View>
          </Press>
        </Animated.View>
      ) : null}
      {reviewCount > 0 || filters.review ? (
        <Chip
          testID="filter-review"
          label={`${reviewCount.toLocaleString()} to sort`}
          active={!!filters.review}
          onPress={() => router.push("/review")}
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
