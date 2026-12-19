import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { DateRow } from "@/components/date-row";
import { EmptyState } from "@/components/empty-state";
import { Segmented } from "@/components/segmented";
import { SheetClose } from "@/components/sheet";
import { Button, FieldRow, Input, Row, Screen, Section } from "@/components/ui";
import { today } from "@/lib/date-range";
import { currencySymbol, parseAmount } from "@/lib/money";
import { pick } from "@/lib/picker";
import { accountOptions, pickCategory } from "@/lib/pickers";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import { useAddTransaction } from "@/lib/queries/useTransactions";
import { colors } from "@/theme/colors";

const DIRECTIONS = [
  { key: "out", label: "Spent" },
  { key: "in", label: "Received" },
] as const;

export default function NewTransaction() {
  const params = useLocalSearchParams<{ account?: string }>();
  const { data: allAccounts, isLoading } = useAccounts();
  const { data: categories } = useCategories();
  const add = useAddTransaction();
  // Money goes in and out of accounts, not of the shares inside one.
  const accounts = (allAccounts ?? []).filter((item) => item.parent == null && item.ticker == null);
  const [direction, setDirection] = useState<"out" | "in">("out");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [chosenAccount, setAccount] = useState<number | undefined>(
    params.account ? Number(params.account) : undefined,
  );
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [day, setDay] = useState(today());
  const [error, setError] = useState<string | null>(null);
  // Most people spend from one account, so start there.
  const account =
    accounts.find((item) => item.id === chosenAccount) ??
    accounts.find((item) => item.subtype === "depository") ??
    accounts[0];
  const category = categories?.find((item) => item.id === categoryId);
  const wanted = direction === "out" ? "expense" : "income";

  if (!isLoading && accounts.length === 0) {
    return (
      <>
        <SheetClose />
        <EmptyState
          symbol="building.columns"
          title="Add an account first"
          message="A transaction goes in or out of one of your accounts."
          action={{ label: "Add an Account", onPress: () => router.replace("/account/new") }}
        />
      </>
    );
  }

  const submit = () => {
    const value = Math.abs(parseAmount(amount) ?? 0);
    if (!value) return setError("Enter an amount, such as 12.50.");
    if (!description.trim()) return setError("Say what it was for.");
    if (!account) return setError("Choose an account.");
    setError(null);
    // Noon, so the day is the same in every time zone.
    add.mutate(
      {
        account_id: account.id,
        amount: (direction === "out" ? -value : value).toFixed(2),
        currency: account.currency,
        description: description.trim(),
        category_id: categoryId,
        timestamp: new Date(`${day}T12:00:00.000Z`),
      },
      { onSuccess: () => router.back() },
    );
  };

  return (
    <>
      <SheetClose />
      <Screen>
        <Segmented options={DIRECTIONS} value={direction} onChange={setDirection} />
        <View
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}
        >
          <Text style={{ fontSize: 34, fontWeight: "600", color: colors.secondaryLabel }}>
            {direction === "out" ? "−" : "+"}
            {account ? currencySymbol(account.currency) : ""}
          </Text>
          <Input
            testID="amount"
            value={amount}
            onChangeText={setAmount}
            placeholder="0.00"
            keyboardType="decimal-pad"
            autoFocus
            style={{
              fontSize: 44,
              fontWeight: "700",
              minWidth: 120,
              paddingHorizontal: 0,
              minHeight: 64,
            }}
          />
        </View>
        <Section>
          <FieldRow
            testID="description"
            label="For"
            value={description}
            onChangeText={setDescription}
            placeholder={direction === "out" ? "Groceries, rent, coffee" : "Salary, a gift"}
            maxLength={200}
          />
          <Row
            testID="choose-category"
            title="Category"
            value={category?.name ?? "Worked out for you"}
            chevron
            onPress={() =>
              pickCategory({
                categories: categories?.filter((item) => item.classification === wanted),
                value: categoryId,
                none: "Work it out for me",
                onSelect: setCategoryId,
              })
            }
          />
          <Row
            testID="choose-account"
            title="Account"
            value={account?.name ?? "Choose"}
            chevron
            onPress={() =>
              pick({
                title: "Account",
                value: account?.id,
                options: accountOptions(accounts),
                onSelect: setAccount,
              })
            }
          />
          <DateRow value={day} onChange={setDay} />
        </Section>
        {error ? (
          <Text
            accessibilityRole="alert"
            style={{ fontSize: 15, color: colors.destructive, paddingHorizontal: 16 }}
          >
            {error}
          </Text>
        ) : null}
        <Button
          testID="save-transaction"
          title="Add Transaction"
          loading={add.isPending}
          onPress={submit}
        />
      </Screen>
    </>
  );
}
