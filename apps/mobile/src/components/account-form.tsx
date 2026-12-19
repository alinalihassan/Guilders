import type { MarketSymbol } from "@guilders/api/types";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { AccountIcon, MerchantLogo } from "@/components/logos";
import { Money } from "@/components/money";
import { Card, Divider, FieldRow, Input, Note, Row } from "@/components/ui";
import { type AccountSubtype, accountSubtypeLabels, accountSubtypes } from "@/lib/account-types";
import { useQuote, useSymbolSearch } from "@/lib/queries/useMarket";
import { colors, RADIUS } from "@/theme/colors";

/** What kind of account it is: two rows of four to tap. */
export function SubtypeGrid({
  value,
  onChange,
}: {
  value: AccountSubtype;
  onChange: (subtype: AccountSubtype) => void;
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {accountSubtypes.map((subtype) => {
        const selected = subtype === value;
        return (
          <Pressable
            key={subtype}
            testID={`subtype-${subtype}`}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(subtype)}
            style={{
              flexBasis: "22%",
              flexGrow: 1,
              alignItems: "center",
              gap: 6,
              paddingVertical: 12,
              paddingHorizontal: 2,
              borderRadius: RADIUS,
              borderCurve: "continuous",
              borderWidth: 1.5,
              borderColor: selected ? colors.accent : "transparent",
              backgroundColor: colors.groupedCard,
            }}
          >
            <AccountIcon account={{ image: null, subtype }} size={34} />
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{
                fontSize: 12,
                fontWeight: selected ? "600" : "400",
                color: selected ? colors.accent : colors.label,
              }}
            >
              {accountSubtypeLabels[subtype]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Amounts of shares and coins have more decimals than money. */
export function parseUnits(text: string): number | null {
  const value = Number(text.trim().replace(",", "."));
  return text.trim() && Number.isFinite(value) && value > 0 ? value : null;
}

/** Finds a share, fund or coin and asks how many of it there are. */
export function HoldingFields({
  only,
  symbol,
  onSymbol,
  units,
  onUnits,
  currency,
}: {
  only: "stock" | "crypto";
  symbol: MarketSymbol | null;
  onSymbol: (symbol: MarketSymbol | null) => void;
  units: string;
  onUnits: (units: string) => void;
  currency: string;
}) {
  const [query, setQuery] = useState("");
  const search = useSymbolSearch(symbol ? "" : query);
  const { data: quote, isLoading: pricing, isError } = useQuote(symbol, currency);
  const results = (search.data ?? [])
    .filter((item) => (only === "crypto" ? item.type === "crypto" : item.type !== "crypto"))
    .slice(0, 8);
  const amount = parseUnits(units);

  if (!symbol) {
    return (
      <View style={{ gap: 8 }}>
        <Card>
          <Input
            testID="symbol-search"
            value={query}
            onChangeText={setQuery}
            placeholder={
              only === "crypto" ? "Search coins, such as Bitcoin" : "Search by name or ticker"
            }
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
          />
          {results.map((item) => (
            <View key={`${item.type}-${item.symbol}`}>
              <Divider inset={64} />
              <Row
                title={item.name}
                subtitle={[item.symbol, item.exchange].filter(Boolean).join(" · ")}
                leading={<MerchantLogo name={item.name} logoUrl={item.logo_url} />}
                onPress={() => onSymbol(item)}
              />
            </View>
          ))}
        </Card>
        {search.isFetching ? (
          <ActivityIndicator />
        ) : query.trim() && search.isFetched && results.length === 0 ? (
          <Note style={{ paddingHorizontal: 16 }}>Nothing found by that name.</Note>
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ gap: 8 }}>
      <Card>
        <Row
          title={symbol.name}
          subtitle={[symbol.symbol, symbol.exchange].filter(Boolean).join(" · ")}
          leading={<MerchantLogo name={symbol.name} logoUrl={symbol.logo_url} />}
          trailing={<Text style={{ fontSize: 15, color: colors.accent }}>Change</Text>}
          onPress={() => onSymbol(null)}
        />
        <Divider />
        <FieldRow
          testID="units"
          label={only === "crypto" ? "Amount" : "Shares"}
          value={units}
          onChangeText={onUnits}
          placeholder="0"
          keyboardType="decimal-pad"
        />
      </Card>
      <Note style={{ paddingHorizontal: 16 }}>
        {pricing ? (
          "Looking up today's price…"
        ) : isError || !quote ? (
          "There's no price for this one right now. Try another, or enter a value yourself."
        ) : (
          <>
            <Money
              value={quote.price}
              currency={quote.currency}
              style={{ color: colors.secondaryLabel }}
            />{" "}
            each
            {amount ? (
              <>
                , so{" "}
                <Money
                  value={amount * quote.price}
                  currency={quote.currency}
                  style={{ color: colors.label, fontWeight: "600" }}
                />{" "}
                today
              </>
            ) : null}
            . The value follows the market from here on.
          </>
        )}
      </Note>
    </View>
  );
}
