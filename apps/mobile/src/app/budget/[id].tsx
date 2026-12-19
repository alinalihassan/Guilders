import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useMoneyText } from "@/components/money";
import { faint, IconButton, Keypad } from "@/components/plain/keypad";
import { Words } from "@/components/plain/kit";
import { EDGE, usePlain } from "@/components/plain/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { suggestBudget } from "@/lib/budgets";
import { today } from "@/lib/date-range";
import { currencySymbol } from "@/lib/money";
import { useCategories } from "@/lib/queries/useCategories";
import { useBudgets, useSetBudgets } from "@/lib/queries/useInsights";

/** What a category gets every month. Entered like any other amount. */
export default function BudgetPage() {
  const params = useLocalSearchParams<{ id: string; month?: string }>();
  const id = Number(params.id);
  const scheme = useColorScheme();
  const plain = usePlain();
  const { top } = useSafeAreaInsets();
  const moneyText = useMoneyText();
  const { data: categories } = useCategories();
  const { data: budgets } = useBudgets(params.month ?? today().slice(0, 7));
  const set = useSetBudgets();
  const category = categories?.find((item) => item.id === id);
  const line =
    budgets?.budgets.find((item) => item.category_id === id) ??
    budgets?.others.find((item) => item.category_id === id);
  const current = category?.monthly_budget != null ? Number(category.monthly_budget) : null;
  const [typed, setTyped] = useState<string | null>(null);
  const start = current ?? (line && line.usual > 0 ? suggestBudget(line.usual) : null);
  const amount = typed ?? (start != null ? String(start) : "");
  const save = (budget: string | null) => {
    if (set.isPending) return;
    set.mutate([{ category_id: id, budget }], { onSuccess: () => router.back() });
  };

  return (
    <View style={{ flex: 1, paddingTop: top, backgroundColor: plain.accent }}>
      {/* The page is dark in the light, and light in the dark. */}
      {/* oxlint-disable-next-line react/style-prop-object -- expo-status-bar's style is a name */}
      <StatusBar style={scheme === "dark" ? "dark" : "light"} />
      <View style={{ paddingHorizontal: EDGE - 8, height: 44, alignItems: "flex-start" }}>
        <IconButton symbol="xmark" label="Close" onPress={() => router.back()} />
      </View>
      <Keypad
        symbol={currencySymbol(budgets?.currency ?? "EUR")}
        amount={amount}
        suggested={typed == null}
        onChange={setTyped}
        actions={[
          ...(current != null
            ? [
                {
                  title: "Remove",
                  testID: "remove-budget",
                  empty: true,
                  onPress: () => save(null),
                },
              ]
            : []),
          {
            title: current != null ? "Save" : "Set budget",
            testID: "save-budget",
            solid: true,
            onPress: () => save(String(Number(amount))),
          },
        ]}
      >
        <View style={{ paddingHorizontal: EDGE, paddingTop: 20 }}>
          <Words bold size={32} color={plain.onAccent}>
            {category?.name ?? " "}
            <Words bold size={32} color={faint(plain.onAccent, 0.6)}>
              {" a month"}
            </Words>
          </Words>
          {line && line.usual > 0 ? (
            <Words bold size={20} color={faint(plain.onAccent, 0.6)}>
              {`Usually ${moneyText(line.usual, budgets!.currency, { cents: false })}`}
            </Words>
          ) : null}
        </View>
      </Keypad>
    </View>
  );
}
