import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";

import { AccountIcon } from "@/components/logos";
import { Balance } from "@/components/plain/balance";
import { Fact, Page, Pill, Words } from "@/components/plain/kit";
import { EDGE, usePlain } from "@/components/plain/theme";
import { SymbolView } from "@/components/symbol";
import { type AccountGroup, type AccountGroupKey, groupAccounts } from "@/lib/account-groups";
import { accountSource } from "@/lib/account-types";
import { openAccount } from "@/lib/navigate";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useRates } from "@/lib/queries/useRates";
import { useUser } from "@/lib/queries/useUser";

/** What you have: one figure, how it got there, and what it is made of. */
export default function MoneyPage() {
  const { data: accounts } = useAccounts();
  const { data: rates } = useRates();
  const { data: user } = useUser();
  const currency = user?.currency ?? "EUR";
  const groups = groupAccounts(accounts, rates, currency);
  const ready = accounts && rates && user;

  if (ready && accounts.length === 0) return <Welcome />;

  return (
    <Page>
      <Balance
        value={ready ? groups.reduce((sum, group) => sum + group.total, 0) : undefined}
        currency={currency}
      />
      {ready ? <Groups groups={groups} currency={currency} /> : null}
    </Page>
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
