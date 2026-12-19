import type { Recurring } from "@guilders/api/types";
import { router, useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";

import { EmptyState } from "@/components/empty-state";
import { RecurringLogo } from "@/components/logos";
import { Money } from "@/components/money";
import { SheetClose } from "@/components/sheet";
import { Button, Note, Row, Screen, Section } from "@/components/ui";
import { formatDay } from "@/lib/date-range";
import { showTransactions } from "@/lib/navigate";
import { pick } from "@/lib/picker";
import { useCategories } from "@/lib/queries/useCategories";
import { useChangeRecurring, useDecideRecurring, useRecurring } from "@/lib/queries/useInsights";
import { useMerchants } from "@/lib/queries/useMerchants";
import { CADENCE_LABEL, daysUntil, priceChange } from "@/lib/recurring";
import { colors } from "@/theme/colors";

export default function RecurringScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { data, isLoading } = useRecurring();
  const { data: merchants } = useMerchants();
  const { data: categories } = useCategories();
  const decide = useDecideRecurring();
  const change = useChangeRecurring();
  const item = data?.find((candidate) => candidate.key === key);

  if (!item) {
    return (
      <>
        <SheetClose />
        {isLoading ? null : (
          <EmptyState symbol="repeat" title="No longer recurring" message="This one was removed." />
        )}
      </>
    );
  }
  const merchant = merchants?.find((candidate) => candidate.id === item.merchant_id);
  const category = categories?.find((candidate) => candidate.id === item.category_id);
  const changed = priceChange(item);
  const history = item.history.toSorted((a, b) => b.date.localeCompare(a.date));
  const yearly = Math.abs(item.monthly_amount) * 12;

  return (
    <>
      <SheetClose />
      <Screen>
        <View style={{ alignItems: "center", gap: 8 }}>
          <RecurringLogo merchant={merchant} category={category} size={60} />
          <Text
            style={{ fontSize: 20, fontWeight: "600", color: colors.label, textAlign: "center" }}
          >
            {merchant?.name ?? "Payment"}
          </Text>
          <Money
            value={item.last_amount}
            currency={item.currency}
            signed
            style={{ fontSize: 36, fontWeight: "700" }}
          />
          <Text style={{ fontSize: 15, color: colors.secondaryLabel, textAlign: "center" }}>
            {item.missed_date
              ? `Expected ${formatDay(item.missed_date)}, not seen since`
              : `${CADENCE_LABEL[item.cadence]}, next ${formatDay(item.next_date, { weekday: true })} (${daysUntil(item.next_date)})`}
          </Text>
        </View>

        {item.status === "detected" ? (
          <View style={{ gap: 10 }}>
            <Note style={{ textAlign: "center" }}>This looks like it repeats. Is that right?</Note>
            <Button
              testID="confirm-recurring"
              title="Yes, It Repeats"
              onPress={() => decide.mutate({ keys: [item.key], status: "confirmed" })}
            />
          </View>
        ) : null}

        <Section>
          {item.plan_id != null ? (
            <Row
              title="Repeats"
              value={CADENCE_LABEL[item.cadence]}
              chevron
              onPress={() =>
                pick<Recurring["cadence"]>({
                  title: "Repeats",
                  value: item.cadence,
                  options: (Object.keys(CADENCE_LABEL) as Recurring["cadence"][]).map((value) => ({
                    value,
                    label: CADENCE_LABEL[value],
                  })),
                  onSelect: (cadence) => change.mutate({ id: item.plan_id!, cadence }),
                })
              }
            />
          ) : (
            <Row title="Repeats" value={CADENCE_LABEL[item.cadence]} />
          )}
          <Row
            title="A year"
            trailing={
              <Money
                value={yearly}
                currency={item.currency}
                cents={false}
                style={{ fontSize: 17, color: colors.secondaryLabel }}
              />
            }
          />
          {category ? <Row title="Category" value={category.name} /> : null}
          {changed ? (
            <Row
              title="Price"
              trailing={
                <Text style={{ fontSize: 16, color: colors.attention }}>
                  {changed.difference < 0 === item.amount < 0 ? "Went up by " : "Went down by "}
                  <Money
                    value={Math.abs(changed.difference)}
                    currency={item.currency}
                    style={{ fontSize: 16, color: colors.attention }}
                  />
                </Text>
              }
            />
          ) : null}
        </Section>

        {history.length ? (
          <Section title="Payments">
            {history.slice(0, 12).map((payment) => (
              <Row
                key={payment.transaction_id}
                title={formatDay(payment.date, { year: true })}
                trailing={
                  <Money
                    value={payment.amount}
                    currency={item.currency}
                    signed
                    style={{ fontSize: 16 }}
                  />
                }
                chevron
                onPress={() => router.push(`/transaction/${payment.transaction_id}`)}
              />
            ))}
          </Section>
        ) : null}

        <Section>
          <Row
            title="All Payments"
            titleStyle={{ color: colors.accent }}
            onPress={() => {
              router.back();
              showTransactions({ merchant: item.merchant_id });
            }}
          />
          <Row
            testID="dismiss-recurring"
            title={item.plan_id != null ? "Stop Tracking" : "This Doesn't Repeat"}
            destructive
            onPress={() => {
              decide.mutate({ keys: [item.key], status: "dismissed" });
              router.back();
            }}
          />
        </Section>
      </Screen>
    </>
  );
}
