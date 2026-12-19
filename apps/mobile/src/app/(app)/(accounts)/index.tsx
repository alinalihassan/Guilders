import type { Account } from "@guilders/api/types";
import { router } from "expo-router";
import { Stack } from "expo-router/stack";

import { EmptyState } from "@/components/empty-state";
import { AccountIcon } from "@/components/logos";
import { Money } from "@/components/money";
import { RowsSkeleton } from "@/components/skeleton";
import { settingsButton } from "@/components/toolbar-buttons";
import { Card, Row, Screen, Section } from "@/components/ui";
import { useRefresh } from "@/hooks/use-refresh";
import { groupAccounts } from "@/lib/account-groups";
import { accountSource } from "@/lib/account-types";
import { toolbarIcon } from "@/lib/icons";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useRates } from "@/lib/queries/useRates";
import { useUser } from "@/lib/queries/useUser";
import { colors } from "@/theme/colors";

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
          groups.map((group) => (
            <Section
              key={group.key}
              title={group.label}
              inset={64}
              action={
                <Money
                  value={group.total}
                  currency={currency}
                  cents={false}
                  style={{ fontSize: 16, color: colors.secondaryLabel }}
                />
              }
            >
              {group.accounts.map((account) => (
                <Row
                  key={account.id}
                  testID={`account-${account.id}`}
                  title={account.name}
                  subtitle={accountSource(account)}
                  leading={<AccountIcon account={account} />}
                  trailing={
                    <Money
                      value={account.value}
                      currency={account.currency}
                      style={{ fontSize: 16, fontWeight: "500" }}
                    />
                  }
                  chevron
                  onPress={() => openAccount(account)}
                />
              ))}
            </Section>
          ))
        )}
      </Screen>
    </>
  );
}
