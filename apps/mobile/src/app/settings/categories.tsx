import { router } from "expo-router";
import { Stack } from "expo-router/stack";

import { CategoryIcon } from "@/components/logos";
import { Money } from "@/components/money";
import { RowsSkeleton } from "@/components/skeleton";
import { Card, Row, Screen, Section } from "@/components/ui";
import { toolbarIcon } from "@/lib/icons";
import { useCategories } from "@/lib/queries/useCategories";
import { useUser } from "@/lib/queries/useUser";
import { buildCategoryTree, flattenCategoryTree } from "@/lib/utils/category-tree";
import { colors } from "@/theme/colors";

export default function Categories() {
  const { data: categories, isLoading } = useCategories();
  const { data: user } = useUser();
  const list = (classification: "expense" | "income") =>
    flattenCategoryTree(
      buildCategoryTree(
        (categories ?? []).filter((item) => item.classification === classification),
      ),
      { withDepth: true },
    );

  const section = (title: string, classification: "expense" | "income") => {
    const items = list(classification);
    if (items.length === 0) return null;
    return (
      <Section title={title} inset={64}>
        {items.map((category) => (
          <Row
            key={category.id}
            testID={`category-${category.id}`}
            title={category.name}
            leading={<CategoryIcon category={category} size={category.depth ? 28 : 36} />}
            titleStyle={category.depth ? { color: colors.secondaryLabel } : undefined}
            trailing={
              category.monthly_budget != null ? (
                <Money
                  value={category.monthly_budget}
                  currency={user?.currency ?? "EUR"}
                  cents={false}
                  style={{ fontSize: 15, color: colors.secondaryLabel }}
                />
              ) : undefined
            }
            chevron
            onPress={() => router.push({ pathname: "/category/[id]", params: { id: category.id } })}
          />
        ))}
      </Section>
    );
  };

  return (
    <>
      <Stack.Toolbar placement="right" tintColor={colors.label}>
        <Stack.Toolbar.Button
          icon={toolbarIcon("plus")}
          accessibilityLabel="Add category"
          onPress={() => router.push({ pathname: "/category/[id]", params: { id: "new" } })}
        />
      </Stack.Toolbar>
      <Screen>
        {isLoading ? (
          <Card>
            <RowsSkeleton rows={8} />
          </Card>
        ) : (
          <>
            {section("Spending", "expense")}
            {section("Income", "income")}
          </>
        )}
      </Screen>
    </>
  );
}
