import type { Account } from "@guilders/api/types";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";

import { parseUnits } from "@/components/account-form";
import { SheetClose } from "@/components/sheet";
import { RowsSkeleton } from "@/components/skeleton";
import { Button, Card, FieldRow, Input, Note, Screen, Section } from "@/components/ui";
import { parseAmount } from "@/lib/money";
import { useAccount, useUpdateAccount } from "@/lib/queries/useAccounts";
import { colors } from "@/theme/colors";

export default function EditAccount() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { data: account } = useAccount(id);
  return (
    <>
      <SheetClose />
      {account ? (
        <Form account={account} />
      ) : (
        <Screen>
          <Card>
            <RowsSkeleton rows={3} />
          </Card>
        </Screen>
      )}
    </>
  );
}

function Form({ account }: { account: Account }) {
  const update = useUpdateAccount();
  const synced = account.institution_connection_id != null;
  const priced = account.ticker != null && account.units != null;
  const hasHoldings = (account.children?.length ?? 0) > 0;
  const [name, setName] = useState(account.name);
  const [value, setValue] = useState(Number(account.value).toFixed(2));
  const [units, setUnits] = useState(account.units == null ? "" : String(Number(account.units)));
  const [notes, setNotes] = useState(account.notes);
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    if (!name.trim()) return setError("Give the account a name.");
    const change: Parameters<typeof update.mutate>[0]["account"] = { name: name.trim(), notes };
    if (priced && !synced) {
      const amount = parseUnits(units);
      if (!amount) return setError("Enter how many you hold.");
      change.units = String(Number(amount.toFixed(8)));
    } else if (!synced && !hasHoldings) {
      const amount = parseAmount(value);
      if (amount == null) return setError("Enter a number, such as 1250.50.");
      change.value = String(amount);
    }
    setError(null);
    update.mutate({ id: account.id, account: change }, { onSuccess: () => router.back() });
  };

  return (
    <Screen>
      <Section
        footer={
          synced
            ? "The balance comes from your bank."
            : priced
              ? "The value is what you hold times today's price."
              : hasHoldings
                ? "The value is what its holdings add up to."
                : "Changing the value is written down as today's balance."
        }
      >
        <FieldRow
          testID="account-name"
          label="Name"
          value={name}
          onChangeText={setName}
          autoCorrect={false}
          maxLength={100}
        />
        {priced && !synced ? (
          <FieldRow
            testID="units"
            label={account.subtype === "crypto" ? "Amount" : "Shares"}
            value={units}
            onChangeText={setUnits}
            keyboardType="decimal-pad"
          />
        ) : !synced && !hasHoldings ? (
          <FieldRow
            testID="account-value"
            label="Value"
            value={value}
            onChangeText={setValue}
            keyboardType="numbers-and-punctuation"
          />
        ) : null}
      </Section>
      <Section title="Notes">
        <Input
          value={notes}
          onChangeText={setNotes}
          placeholder="Anything worth remembering"
          multiline
          style={{ minHeight: 96, textAlignVertical: "top" }}
        />
      </Section>
      {error ? (
        <Text
          accessibilityRole="alert"
          style={{ fontSize: 15, color: colors.destructive, paddingHorizontal: 16 }}
        >
          {error}
        </Text>
      ) : null}
      <Button testID="save-account" title="Save" loading={update.isPending} onPress={save} />
      {synced ? (
        <Note style={{ textAlign: "center" }}>Disconnect it on the web dashboard.</Note>
      ) : null}
    </Screen>
  );
}
