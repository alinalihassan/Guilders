import type { Account } from "@guilders/api/types";
import { router } from "expo-router";
import { Stack } from "expo-router/stack";
import { Text, View } from "react-native";

import { Sparkline } from "@/components/charts";
import { EmptyState } from "@/components/empty-state";
import { AccountIcon } from "@/components/logos";
import { Money } from "@/components/money";
import { RowsSkeleton } from "@/components/skeleton";
import { settingsButton } from "@/components/toolbar-buttons";
import { Card, Divider, Row, Screen } from "@/components/ui";
import { useRefresh } from "@/hooks/use-refresh";
import { type AccountGroup, groupAccounts } from "@/lib/account-groups";
import { accountSource } from "@/lib/account-types";
import { toolbarIcon } from "@/lib/icons";
import { formatPercent } from "@/lib/money";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useBalanceHistory } from "@/lib/queries/useBalanceHistory";
import { useRates } from "@/lib/queries/useRates";
import { useUser } from "@/lib/queries/useUser";
import { chartColors, colors, GROUP_COLORS } from "@/theme/colors";

export function openAccount(account: Pick<Account, "id">) {
  router.push({ pathname: "/(app)/(accounts)/account/[id]", params: { id: account.id } });
}

export default function Accounts() {
  const { data: accounts, isLoading } = useAccounts();
  const { data: rates } = useRates();
  const { data: user } = useUser();
  const refresh = useRefresh();
  const currency = user?.currency ?? "EUR";
  const groups = groupAccounts(accounts, rates, currency);

  return (
    <>
      <Stack.Toolbar placement="right" tintColor={colors.label}>
        <Stack.Toolbar.Button
          icon={toolbarIcon("plus")}
          accessibilityLabel="Add account"
          onPress={() => router.push("/account/new")}
        />
        {settingsButton()}
      </Stack.Toolbar>
      <Screen {...refresh} contentContainerStyle={groups.length ? undefined : { flexGrow: 1 }}>
        {isLoading ? (
          <Card>
            <RowsSkeleton rows={5} />
          </Card>
        ) : groups.length === 0 ? (
          <EmptyState
            symbol="building.columns"
            title="No accounts yet"
            message="Add what you own and what you owe to see what you're worth."
            action={{ label: "Add an Account", onPress: () => router.push("/account/new") }}
          />
        ) : (
          <>
            <Summary groups={groups} currency={currency} />
            {groups.map((group) => (
              <View key={group.key} style={{ gap: 8 }}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "baseline",
                    paddingHorizontal: 4,
                    gap: 8,
                  }}
                >
                  <Text style={{ flex: 1, fontSize: 20, fontWeight: "700", color: colors.label }}>
                    {group.label}
                  </Text>
                  <Money
                    value={group.total}
                    currency={currency}
                    cents={false}
                    style={{ fontSize: 17, fontWeight: "600" }}
                  />
                </View>
                <Card>
                  {group.accounts.map((account, index) => (
                    <View key={account.id}>
                      {index > 0 ? <Divider inset={64} /> : null}
                      <AccountRow account={account} />
                    </View>
                  ))}
                </Card>
              </View>
            ))}
          </>
        )}
      </Screen>
    </>
  );
}

/** What is owned and what is owed, and what the owned part is made of. */
function Summary({ groups, currency }: { groups: AccountGroup[]; currency: string }) {
  const owned = groups.filter((group) => group.total > 0);
  const assets = owned.reduce((sum, group) => sum + group.total, 0);
  const debts = groups.reduce((sum, group) => sum + Math.min(group.total, 0), 0);
  const size = groups.reduce((sum, group) => sum + Math.abs(group.total), 0) || 1;
  const figure = { fontSize: 28, lineHeight: 34, fontWeight: "700", letterSpacing: -0.5 } as const;
  const label = { fontSize: 15, color: colors.secondaryLabel } as const;
  return (
    <Card style={{ padding: 16, gap: 14 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={label}>You own</Text>
          <Money
            value={assets}
            currency={currency}
            cents={false}
            adjustsFontSizeToFit
            numberOfLines={1}
            style={figure}
          />
        </View>
        {debts < 0 ? (
          <View style={{ flex: 1 }}>
            <Text style={label}>You owe</Text>
            <Money
              value={-debts}
              currency={currency}
              cents={false}
              adjustsFontSizeToFit
              numberOfLines={1}
              style={figure}
            />
          </View>
        ) : null}
      </View>
      {/* Every group by its size, debts too, so the bar shows how much of it is borrowed. */}
      <View style={{ flexDirection: "row", gap: 3, height: 10 }}>
        {groups.map((group) => (
          <View
            key={group.key}
            style={{
              flexGrow: Math.abs(group.total) / size,
              minWidth: 6,
              borderRadius: 5,
              backgroundColor: GROUP_COLORS[group.key],
            }}
          />
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 4 }}>
        {groups.map((group) => (
          <View key={group.key} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: GROUP_COLORS[group.key],
              }}
            />
            <Text style={{ fontSize: 14, color: colors.secondaryLabel }}>
              {group.label}{" "}
              <Text style={{ color: colors.label, fontWeight: "600" }}>
                {formatPercent(Math.abs(group.total) / size)}
              </Text>
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

/** One account: what it holds, and which way it went over the past month. */
function AccountRow({ account }: { account: Account }) {
  const { data } = useBalanceHistory(account.id, "1M");
  const values = (data ?? []).map((item) => Number(item.balance));
  if (values.length) values.push(Number(account.value));
  const change = values.length > 1 ? values.at(-1)! - values[0]! : 0;
  const moved = Math.abs(change) >= 0.005;
  const tint = change > 0 ? colors.positive : colors.destructive;
  const palette = chartColors();
  return (
    <Row
      testID={`account-${account.id}`}
      title={account.name}
      subtitle={accountSource(account)}
      leading={<AccountIcon account={account} />}
      trailing={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          {/* An account that stood still gets no line: a flat one says nothing. */}
          {moved ? (
            <Sparkline values={values} color={change > 0 ? palette.income : palette.over} />
          ) : null}
          <View style={{ alignItems: "flex-end", gap: 2 }}>
            <Money
              value={account.value}
              currency={account.currency}
              style={{ fontSize: 16, fontWeight: "600" }}
            />
            {moved ? (
              <Text style={{ fontSize: 13, color: tint }}>
                {change > 0 ? "▲ " : "▼ "}
                <Money
                  value={Math.abs(change)}
                  currency={account.currency}
                  cents={false}
                  style={{ fontSize: 13, color: tint }}
                />
              </Text>
            ) : null}
          </View>
        </View>
      }
      onPress={() => openAccount(account)}
    />
  );
}
