import { router, useLocalSearchParams } from "expo-router";
import { Alert, View } from "react-native";

import { AccountIcon } from "@/components/logos";
import { Balance } from "@/components/plain/balance";
import { BackTop, Fact, Heading, Page, Pill, TopIcon, Words } from "@/components/plain/kit";
import { Payment } from "@/components/plain/payment";
import { EDGE, usePlain } from "@/components/plain/theme";
import { accountSubtypeLabels, type AccountSubtype } from "@/lib/account-types";
import { formatAgo } from "@/lib/format-time";
import { formatPercent, formatUnits } from "@/lib/money";
import { openAccount, showTransactions } from "@/lib/navigate";
import { useAccount, useRemoveAccount } from "@/lib/queries/useAccounts";
import { useSyncAccount } from "@/lib/queries/useConnections";
import { usePerformance } from "@/lib/queries/useInvestments";
import { useTransactionSearch } from "@/lib/queries/useTransactions";
import { useTransactionNames } from "@/lib/transaction-names";

/** One account, or one holding in it: the same page as Money, about less. */
export default function AccountPage() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const plain = usePlain();
  const { data: account, isLoading, error } = useAccount(id);
  const { data: transactions } = useTransactionSearch({ account: id }, { limit: 6 });
  const invests = account?.subtype === "brokerage" || account?.ticker != null;
  const { data: performance } = usePerformance(id, invests);
  const names = useTransactionNames();
  const remove = useRemoveAccount();
  const sync = useSyncAccount();

  if (!account) {
    return (
      <Page top={<BackTop />}>
        {isLoading ? null : (
          <View style={{ paddingHorizontal: EDGE, paddingTop: 48, gap: 12 }}>
            <Words bold size={32}>
              This account is gone.
            </Words>
            <Words quiet size={20}>
              {error?.message ?? "It may have been deleted."}
            </Words>
          </View>
        )}
      </Page>
    );
  }

  const synced = account.institution_connection_id != null;
  const holdings = (account.children ?? []).toSorted((a, b) => Number(b.value) - Number(a.value));
  const gain = performance ? Number(performance.total_gain) : 0;
  const paid = performance?.cost != null ? Number(performance.cost) : null;
  const byHand = !synced && !account.ticker && holdings.length === 0;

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
    <Page
      top={
        <BackTop>
          {synced ? (
            <TopIcon
              symbol="arrow.triangle.2.circlepath"
              label="Update now"
              disabled={sync.isPending}
              onPress={() => sync.mutate({ accountId: account.id })}
            />
          ) : null}
          <TopIcon
            symbol="pencil"
            label="Edit account"
            onPress={() =>
              router.push({ pathname: "/account/edit/[id]", params: { id: account.id } })
            }
          />
        </BackTop>
      }
    >
      <Balance
        accountId={account.id}
        name={account.name}
        value={Number(account.value)}
        currency={account.currency}
        cents
      />

      {performance && (paid != null || gain !== 0) ? (
        <View style={{ marginTop: 24 }}>
          {paid != null ? (
            <Fact
              label="Paid"
              note={
                account.ticker && account.units
                  ? `${formatUnits(Number(account.units))} × ${account.ticker}`
                  : null
              }
              amount={paid}
              currency={account.currency}
            />
          ) : null}
          <Fact
            label={gain < 0 ? "Lost" : "Earned"}
            note={paid ? formatPercent(gain / paid) : null}
            amount={Math.abs(gain)}
            currency={performance.currency}
          />
        </View>
      ) : null}

      {holdings.length > 0 ? (
        <View style={{ marginTop: 20 }}>
          {holdings.map((holding) => (
            <Fact
              key={holding.id}
              testID={`account-${holding.id}`}
              size={17}
              leading={<AccountIcon account={holding} size={40} disc={plain.soft} />}
              label={holding.name}
              note={
                holding.ticker && holding.units
                  ? `${formatUnits(Number(holding.units))} × ${holding.ticker}`
                  : accountSubtypeLabels[holding.subtype as AccountSubtype]
              }
              amount={holding.value}
              currency={holding.currency}
              cents
              onPress={() => openAccount(holding)}
            />
          ))}
        </View>
      ) : null}

      {transactions?.items.length ? (
        <>
          <Heading>Latest</Heading>
          {transactions.items.map((item) => (
            <Payment key={item.id} item={item} names={names} showDay />
          ))}
        </>
      ) : null}

      <View style={{ paddingHorizontal: EDGE, paddingTop: 28, gap: 10 }}>
        {transactions && transactions.total > transactions.items.length ? (
          <Pill
            testID="all-payments"
            title={`All ${transactions.total.toLocaleString()} payments`}
            onPress={() => showTransactions({ account: account.id })}
          />
        ) : null}
        {byHand ? (
          <Pill
            solid
            testID="add-transaction"
            title="Add a payment"
            onPress={() =>
              router.push({ pathname: "/transaction/new", params: { account: account.id } })
            }
          />
        ) : null}
        <Pill testID="delete-account" title="Delete account" onPress={confirmDelete} />
        {account.notes ? <Words style={{ paddingTop: 16 }}>{account.notes}</Words> : null}
        <Words quiet size={15} style={{ paddingTop: 8 }}>
          {synced
            ? `Kept up to date by ${account.institutionConnection?.institution?.name ?? "your bank"}`
            : account.ticker
              ? "Follows the market price"
              : "You keep this account up to date yourself"}
          {`. Changed ${formatAgo(new Date(account.updated_at))}.`}
        </Words>
      </View>
    </Page>
  );
}
