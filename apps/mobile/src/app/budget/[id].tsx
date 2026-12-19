import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { CategoryIcon } from "@/components/logos";
import { Money } from "@/components/money";
import { SheetClose } from "@/components/sheet";
import { Button, FieldRow, Note, Screen, Section } from "@/components/ui";
import { suggestBudget } from "@/lib/budgets";
import { formatMonth, today } from "@/lib/date-range";
import { parseAmount } from "@/lib/money";
import { useCategories } from "@/lib/queries/useCategories";
import { useBudgets, useSetBudgets } from "@/lib/queries/useInsights";
import { colors } from "@/theme/colors";

export default function BudgetScreen() {
  const params = useLocalSearchParams<{ id: string; month?: string }>();
  const id = Number(params.id);
  const thisMonth = today().slice(0, 7);
  const month = params.month ?? thisMonth;
  const { data: categories } = useCategories();
  const { data: budgets } = useBudgets(month);
  const set = useSetBudgets();
  const category = categories?.find((item) => item.id === id);
  const line =
    budgets?.budgets.find((item) => item.category_id === id) ??
    budgets?.others.find((item) => item.category_id === id);
  const current = category?.monthly_budget != null ? Number(category.monthly_budget) : null;
  const suggestion = line && line.usual > 0 ? suggestBudget(line.usual) : null;
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const value =
    text ?? (current != null ? String(current) : suggestion != null ? String(suggestion) : "");
  const currency = budgets?.currency ?? "EUR";

  const save = () => {
    const amount = parseAmount(value);
    if (amount == null || amount <= 0) return setError("Enter an amount above zero.");
    setError(null);
    set.mutate([{ category_id: id, budget: String(amount) }], { onSuccess: () => router.back() });
  };

  return (
    <>
      <SheetClose />
      <Screen>
        <View style={{ alignItems: "center", gap: 8 }}>
          <CategoryIcon category={category} size={60} />
          <Text style={{ fontSize: 22, fontWeight: "700", color: colors.label }}>
            {category?.name ?? "Budget"}
          </Text>
          {line ? (
            <Note style={{ textAlign: "center" }}>
              <Money
                value={line.spent}
                currency={currency}
                cents="auto"
                style={{ color: colors.secondaryLabel }}
              />{" "}
              spent {month === thisMonth ? "this month" : `in ${formatMonth(month)}`}
              {line.usual > 0 ? (
                <>
                  , usually{" "}
                  <Money
                    value={line.usual}
                    currency={currency}
                    cents={false}
                    style={{ color: colors.secondaryLabel }}
                  />
                </>
              ) : null}
            </Note>
          ) : null}
        </View>
        <Section footer="The same amount every month. It covers this category's subcategories too.">
          <FieldRow
            testID="budget-amount"
            label="A month"
            value={value}
            onChangeText={setText}
            placeholder="0"
            keyboardType="decimal-pad"
            autoFocus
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
        <Button
          testID="save-budget"
          title={current != null ? "Save" : "Set Budget"}
          loading={set.isPending}
          onPress={save}
        />
        {current != null ? (
          <Button
            testID="remove-budget"
            variant="destructive"
            title="Remove Budget"
            onPress={() =>
              set.mutate([{ category_id: id, budget: null }], { onSuccess: () => router.back() })
            }
          />
        ) : null}
      </Screen>
    </>
  );
}
