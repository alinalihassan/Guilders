import { router, useLocalSearchParams } from "expo-router";
import { Stack } from "expo-router/stack";
import { Alert, Text, View } from "react-native";

import { BalanceCard } from "@/components/balance-card";
import { EmptyState } from "@/components/empty-state";
import { AccountIcon } from "@/components/logos";
import { Money } from "@/components/money";
import { RowsSkeleton, Skeleton } from "@/components/skeleton";
import { TransactionRows } from "@/components/transaction-list";
import { Button, Card, Note, Row, Screen, Section, SectionLink } from "@/components/ui";
import { useRefresh } from "@/hooks/use-refresh";
import { accountSource, accountSubtypeLabels, type AccountSubtype } from "@/lib/account-types";
import { formatAgo } from "@/lib/format-time";
import { toolbarIcon } from "@/lib/icons";
import { formatPercent, formatUnits } from "@/lib/money";
import { showTransactions } from "@/lib/navigate";
import { useAccount, useRemoveAccount } from "@/lib/queries/useAccounts";
import { useSyncAccount } from "@/lib/queries/useConnections";
import { usePerformance } from "@/lib/queries/useInvestments";
import { useTransactionSearch } from "@/lib/queries/useTransactions";
import { colors } from "@/theme/colors";

import { openAccount } from "../index";

export default function AccountScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { data: account, isLoading, error } = useAccount(id);
  const { data: transactions } = useTransactionSearch({ account: id }, { limit: 8 });
  const invests = account?.subtype === "brokerage" || account?.ticker != null;
  const { data: performance } = usePerformance(id, invests);
  const remove = useRemoveAccount();
  const sync = useSyncAccount();
  const refresh = useRefresh();

  if (isLoading) {
    return (
      <Screen>
        <Skeleton height={320} radius={16} />
        <Card>
          <RowsSkeleton rows={4} />
        </Card>
      </Screen>
    );
  }
  if (!account) {
    return (
      <EmptyState
        symbol="exclamationmark.triangle"
        title="Account not found"
        message={error?.message ?? "It may have been deleted."}
      />
    );
  }

  const synced = account.institution_connection_id != null;
  const holdings = (account.children ?? []).toSorted((a, b) => Number(b.value) - Number(a.value));
  const gain = performance ? Number(performance.total_gain) : 0;
  const paid = performance?.cost != null ? Number(performance.cost) : null;

  const confirmDelete = () =>
    Alert.alert(
      `Delete ${account.name}?`,
      "Its transactions and history are deleted too. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => remove.mutate(account.id, { onSuccess: () => router.back() }),
        },
      ],
    );

  return (
    <>
      <Stack.Screen options={{ title: account.name }} />
      <Stack.Toolbar placement="right" tintColor={colors.label}>
        {synced ? (
          <Stack.Toolbar.Button
            icon={toolbarIcon("arrow.triangle.2.circlepath")}
            accessibilityLabel="Update now"
            disabled={sync.isPending}
            onPress={() => sync.mutate({ accountId: account.id })}
          />
        ) : null}
        <Stack.Toolbar.Button
          icon={toolbarIcon("pencil")}
          accessibilityLabel="Edit account"
          onPress={() =>
            router.push({ pathname: "/account/edit/[id]", params: { id: account.id } })
          }
        />
        <Stack.Toolbar.Button
          icon={toolbarIcon("trash")}
          accessibilityLabel="Delete account"
          onPress={confirmDelete}
        />
      </Stack.Toolbar>
      <Screen {...refresh}>
        <BalanceCard
          accountId={account.id}
          value={Number(account.value)}
          currency={account.currency}
          caption={accountSource(account)}
        />

        {account.ticker && account.units ? (
          <Section>
            <Row
              title="Holding"
              value={`${formatUnits(Number(account.units))} × ${account.ticker}`}
            />
            {paid != null ? (
              <Row
                title="Paid"
                trailing={
                  <Money value={paid} currency={account.currency} style={{ fontSize: 17 }} />
                }
              />
            ) : null}
            {performance && (paid != null || gain !== 0) ? (
              <Row
                title="Earned"
                trailing={
                  <Text style={{ fontSize: 17 }}>
                    <Money
                      value={gain}
                      currency={performance.currency}
                      signed
                      style={{ fontSize: 17 }}
                    />
                    {paid ? (
                      <Text style={{ color: colors.secondaryLabel }}>
                        {" "}
                        ({formatPercent(gain / paid)})
                      </Text>
                    ) : null}
                  </Text>
                }
              />
            ) : null}
          </Section>
        ) : null}

        {holdings.length > 0 ? (
          <Section
            title="Holdings"
            inset={64}
            action={
              performance && gain !== 0 ? (
                <Text style={{ fontSize: 15, color: colors.secondaryLabel }}>
                  <Money
                    value={gain}
                    currency={performance.currency}
                    signed
                    cents={false}
                    style={{ fontSize: 15 }}
                  />{" "}
                  earned
                </Text>
              ) : undefined
            }
          >
            {holdings.map((holding) => (
              <Row
                key={holding.id}
                title={holding.name}
                subtitle={
                  holding.ticker && holding.units
                    ? `${formatUnits(Number(holding.units))} × ${holding.ticker}`
                    : accountSubtypeLabels[holding.subtype as AccountSubtype]
                }
                leading={<AccountIcon account={holding} />}
                trailing={
                  <Money
                    value={holding.value}
                    currency={holding.currency}
                    style={{ fontSize: 16, fontWeight: "500" }}
                  />
                }
                chevron
                onPress={() => openAccount(holding)}
              />
            ))}
          </Section>
        ) : null}

        {transactions?.items.length ? (
          <Section
            title="Transactions"
            action={
              transactions.total > transactions.items.length ? (
                <SectionLink
                  label={`All ${transactions.total.toLocaleString()}`}
                  onPress={() => showTransactions({ account: account.id })}
                />
              ) : undefined
            }
          >
            <TransactionRows items={transactions.items} showAccount={false} />
          </Section>
        ) : null}

        {!synced && !account.ticker && holdings.length === 0 ? (
          <Button
            testID="add-transaction"
            variant="tinted"
            title="Add a Transaction"
            onPress={() =>
              router.push({ pathname: "/transaction/new", params: { account: account.id } })
            }
          />
        ) : null}

        {account.notes ? (
          <Section title="Notes">
            <View style={{ padding: 16 }}>
              <Text style={{ fontSize: 16, lineHeight: 22, color: colors.label }}>
                {account.notes}
              </Text>
            </View>
          </Section>
        ) : null}

        <Note style={{ textAlign: "center" }}>
          {synced
            ? `Kept up to date by ${account.institutionConnection?.institution?.name ?? "your bank"}`
            : account.ticker
              ? "Follows the market price"
              : "You keep this account up to date yourself"}
          {`. Changed ${formatAgo(new Date(account.updated_at))}.`}
        </Note>
      </Screen>
    </>
  );
}
