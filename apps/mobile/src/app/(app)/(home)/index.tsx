import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";

import type { Point } from "@/components/charts";
import { AccountIcon } from "@/components/logos";
import { useMoneyText } from "@/components/money";
import { Trend } from "@/components/plain/charts";
import { Fact, Headline, Page, Pill, Words } from "@/components/plain/kit";
import { EDGE, usePlain } from "@/components/plain/theme";
import { SymbolView } from "@/components/symbol";
import { type AccountGroup, type AccountGroupKey, groupAccounts } from "@/lib/account-groups";
import { accountSource } from "@/lib/account-types";
import { formatDay, today } from "@/lib/date-range";
import { openAccount } from "@/lib/navigate";
import { useAccounts } from "@/lib/queries/useAccounts";
import { type Period, PERIODS, useNetWorthHistory } from "@/lib/queries/useBalanceHistory";
import { useRates } from "@/lib/queries/useRates";
import { useUser } from "@/lib/queries/useUser";

const CHART = 210;

/** What you have: one figure, how it got there, and what it is made of. */
export default function MoneyPage() {
  const { data: accounts } = useAccounts();
  const { data: rates } = useRates();
  const { data: user } = useUser();
  const moneyText = useMoneyText();
  const [period, setPeriod] = useState<Period>("3M");
  const [scrubbed, setScrubbed] = useState<Point | null>(null);
  const { data: history, isLoading } = useNetWorthHistory(period);
  const currency = user?.currency ?? "EUR";
  const groups = groupAccounts(accounts, rates, currency);
  const ready = accounts && rates && user;

  if (ready && accounts.length === 0) return <Welcome />;

  const worth = groups.reduce((sum, group) => sum + group.total, 0);
  const points: Point[] = (history ?? []).map((item) => ({
    date: item.date.slice(0, 10),
    value: Number(item.balance),
  }));
  if (ready && points.length) {
    if (points.at(-1)?.date === today()) points.pop();
    points.push({ date: today(), value: worth });
  }
  const shown = scrubbed?.value ?? worth;
  const change = points.length > 1 ? shown - points[0]!.value : 0;
  const moved = Math.abs(change) >= 0.5;

  return (
    <Page>
      <Headline>{ready ? moneyText(shown, currency, { cents: false }) : " "}</Headline>
      <View style={{ paddingHorizontal: EDGE, height: 28, flexDirection: "row", gap: 8 }}>
        {points.length > 1 ? (
          <Words bold size={20}>
            {moved
              ? `${change > 0 ? "↑" : "↓"} ${moneyText(Math.abs(change), currency, { cents: false })}`
              : "No change"}
          </Words>
        ) : null}
        {scrubbed ? (
          <Words bold quiet size={20}>
            {formatDay(scrubbed.date)}
          </Words>
        ) : null}
      </View>
      <View style={{ height: CHART, marginTop: 28 }}>
        {points.length > 1 ? (
          <Trend key={period} points={points} height={CHART} onScrub={setScrubbed} />
        ) : isLoading || !ready ? null : (
          <Words quiet style={{ paddingHorizontal: EDGE }}>
            The line starts tomorrow.
          </Words>
        )}
      </View>
      <Periods value={period} onChange={setPeriod} />
      {ready ? <Groups groups={groups} currency={currency} /> : null}
    </Page>
  );
}

function Periods({ value, onChange }: { value: Period; onChange: (period: Period) => void }) {
  const plain = usePlain();
  return (
    <View style={{ flexDirection: "row", paddingHorizontal: EDGE - 6, marginTop: 20 }}>
      {PERIODS.map((period) => {
        const isOpen = period === value;
        return (
          <Pressable
            key={period}
            testID={`period-${period}`}
            accessibilityRole="button"
            accessibilityState={{ selected: isOpen }}
            onPress={() => onChange(period)}
            style={{ flex: 1, alignItems: "center" }}
          >
            <View
              style={{
                height: 36,
                minWidth: 56,
                paddingHorizontal: 12,
                borderRadius: 18,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: isOpen ? plain.soft : "transparent",
              }}
            >
              <Words bold size={15} quiet={!isOpen}>
                {period === "ALL" ? "All" : period}
              </Words>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const unfold = LinearTransition.duration(220);

/** Four lines at most. Each one unfolds into its accounts. */
function Groups({ groups, currency }: { groups: AccountGroup[]; currency: string }) {
  const plain = usePlain();
  const [open, setOpen] = useState<AccountGroupKey | null>(null);
  return (
    <View style={{ marginTop: 24 }}>
      {groups.map((group) => {
        const isOpen = open === group.key;
        return (
          <Animated.View key={group.key} layout={unfold}>
            <Fact
              testID={`group-${group.key}`}
              label={group.label}
              amount={group.total}
              currency={currency}
              expanded={isOpen}
              onPress={() => setOpen(isOpen ? null : group.key)}
              trailing={
                <Animated.View
                  style={{
                    transform: [{ rotate: isOpen ? "90deg" : "0deg" }],
                    transitionProperty: "transform",
                    transitionDuration: 220,
                  }}
                >
                  <SymbolView
                    name="chevron.right"
                    size={14}
                    weight="bold"
                    tintColor={plain.quiet}
                  />
                </Animated.View>
              }
            />
            {isOpen ? (
              <Animated.View
                entering={FadeIn.duration(200).delay(60)}
                exiting={FadeOut.duration(100)}
                style={{ paddingBottom: 12 }}
              >
                {group.accounts.map((account) => (
                  <Fact
                    key={account.id}
                    testID={`account-${account.id}`}
                    size={17}
                    label={account.name}
                    note={accountSource(account)}
                    amount={account.value}
                    currency={account.currency}
                    cents
                    leading={<AccountIcon account={account} size={40} disc={plain.soft} />}
                    onPress={() => openAccount(account)}
                  />
                ))}
              </Animated.View>
            ) : null}
          </Animated.View>
        );
      })}
      <Animated.View layout={unfold} style={{ paddingHorizontal: EDGE, paddingTop: 20 }}>
        <Pill
          testID="add-account"
          title="Add an account"
          onPress={() => router.push("/account/new")}
        />
      </Animated.View>
    </View>
  );
}

function Welcome() {
  return (
    <Page>
      <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: EDGE, gap: 28 }}>
        <Words bold size={52} style={{ lineHeight: 54, letterSpacing: -2 }}>
          What do you have?
        </Words>
        <Words quiet size={20}>
          Start with a bank account. Savings, shares, a house and what you owe can come later.
        </Words>
        <Pill
          testID="add-first-account"
          title="Add an account"
          solid
          onPress={() => router.push("/account/new")}
        />
      </View>
    </Page>
  );
}
