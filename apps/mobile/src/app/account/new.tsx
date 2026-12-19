import type { CreateAccount, MarketSymbol } from "@guilders/api/types";
import { router } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";

import { HoldingFields, parseUnits, SubtypeGrid } from "@/components/account-form";
import { SheetClose } from "@/components/sheet";
import { Button, FieldRow, Note, Row, Screen, Section, SectionLink } from "@/components/ui";
import type { AccountSubtype } from "@/lib/account-types";
import { parseAmount } from "@/lib/money";
import { pick } from "@/lib/picker";
import { useAddAccount } from "@/lib/queries/useAccounts";
import { useCurrencies } from "@/lib/queries/useCurrencies";
import { useQuote } from "@/lib/queries/useMarket";
import { useUser } from "@/lib/queries/useUser";
import { sortCurrencies } from "@/lib/utils/currencies";
import { colors } from "@/theme/colors";

const VALUE_LABEL: Partial<Record<AccountSubtype, string>> = {
  depository: "Balance",
  creditcard: "You owe",
  loan: "You owe",
};

const NAME_EXAMPLE: Record<AccountSubtype, string> = {
  depository: "Everyday account",
  brokerage: "Trading 212",
  crypto: "Hardware wallet",
  property: "Our house",
  vehicle: "Car",
  creditcard: "Visa",
  loan: "Mortgage",
  stock: "Company shares",
};

export default function NewAccount() {
  const { data: user } = useUser();
  const { data: currencies } = useCurrencies();
  const add = useAddAccount();
  const [subtype, setSubtype] = useState<AccountSubtype>("depository");
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [chosenCurrency, setCurrency] = useState<string | null>(null);
  const [byHand, setByHand] = useState(false);
  const [symbol, setSymbol] = useState<MarketSymbol | null>(null);
  const [units, setUnits] = useState("");
  const [error, setError] = useState<string | null>(null);
  const currency = chosenCurrency ?? user?.currency ?? "EUR";
  const market = !byHand && (subtype === "stock" || subtype === "crypto") ? subtype : null;
  const { data: quote } = useQuote(market ? symbol : null, user?.currency ?? "EUR");

  const build = (): CreateAccount | string => {
    if (market) {
      const amount = parseUnits(units);
      if (!symbol) return "Search for what you hold and pick it from the list.";
      if (!amount) return `Enter how ${market === "crypto" ? "much" : "many shares"} you hold.`;
      if (!quote)
        return "There's no price for this one yet. Wait a moment, or enter a value yourself.";
      return {
        type: "asset" as CreateAccount["type"],
        subtype: (symbol.type === "crypto" ? "crypto" : "stock") as CreateAccount["subtype"],
        name: symbol.name.slice(0, 100),
        ticker: quote.symbol,
        units: String(Number(amount.toFixed(8))),
        value: (amount * quote.price).toFixed(4),
        currency: quote.currency,
        image: symbol.logo_url,
      };
    }
    const amount = value.trim() === "" ? 0 : parseAmount(value);
    if (!name.trim()) return "Give the account a name.";
    if (amount == null) return "Enter a number, such as 1250.50.";
    return {
      type: (subtype === "creditcard" || subtype === "loan"
        ? "liability"
        : "asset") as CreateAccount["type"],
      subtype: subtype as CreateAccount["subtype"],
      name: name.trim(),
      value: String(amount),
      currency,
    };
  };

  const submit = () => {
    const account = build();
    if (typeof account === "string") return setError(account);
    setError(null);
    add.mutate(account, { onSuccess: () => router.back() });
  };

  return (
    <>
      <SheetClose />
      <Screen>
        <SubtypeGrid
          value={subtype}
          onChange={(next) => {
            setSubtype(next);
            setSymbol(null);
            setUnits("");
            setError(null);
          }}
        />
        {market ? (
          <HoldingFields
            key={market}
            only={market}
            symbol={symbol}
            onSymbol={setSymbol}
            units={units}
            onUnits={setUnits}
            currency={user?.currency ?? "EUR"}
          />
        ) : (
          <Section>
            <FieldRow
              testID="account-name"
              label="Name"
              value={name}
              onChangeText={setName}
              placeholder={NAME_EXAMPLE[subtype]}
              autoCorrect={false}
              maxLength={100}
            />
            <FieldRow
              testID="account-value"
              label={VALUE_LABEL[subtype] ?? "Value"}
              value={value}
              onChangeText={setValue}
              placeholder="0.00"
              keyboardType="decimal-pad"
            />
            <Row
              testID="account-currency"
              title="Currency"
              value={currency}
              chevron
              onPress={() =>
                pick({
                  title: "Currency",
                  searchable: true,
                  value: currency,
                  options: sortCurrencies(currencies).map((item) => ({
                    value: item.code,
                    label: item.code,
                    detail: item.name,
                  })),
                  onSelect: setCurrency,
                })
              }
            />
          </Section>
        )}
        {subtype === "stock" || subtype === "crypto" ? (
          <SectionLink
            label={byHand ? "Find it on the market instead" : "Enter a value yourself instead"}
            onPress={() => setByHand(!byHand)}
          />
        ) : null}
        {error ? (
          <Text
            accessibilityRole="alert"
            style={{ fontSize: 15, color: colors.destructive, paddingHorizontal: 16 }}
          >
            {error}
          </Text>
        ) : null}
        <Button
          testID="save-account"
          title="Add Account"
          loading={add.isPending}
          onPress={submit}
        />
        {market ? null : (
          <Note style={{ textAlign: "center" }}>
            You keep its balance up to date yourself. Banks and brokers are connected on the web
            dashboard.
          </Note>
        )}
      </Screen>
    </>
  );
}
