import type { Category } from "@guilders/api/types";
import { router, useLocalSearchParams } from "expo-router";
import { Stack } from "expo-router/stack";
import { useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";

import { CategoryIcon } from "@/components/logos";
import { Segmented } from "@/components/segmented";
import { SheetClose } from "@/components/sheet";
import { Button, FieldRow, Row, Screen, Section } from "@/components/ui";
import { CATEGORY_ICON_NAMES, categoryIcon } from "@/lib/category-icons";
import { DEFAULT_CATEGORY_COLOR } from "@/lib/config";
import { pick } from "@/lib/picker";
import {
  useAddCategory,
  useCategories,
  useRemoveCategory,
  useUpdateCategory,
} from "@/lib/queries/useCategories";
import { colors } from "@/theme/colors";

const COLORS = [
  "#ef4444",
  "#f97316",
  "#f59e0b",
  "#84cc16",
  "#22c55e",
  "#14b8a6",
  "#06b6d4",
  "#3b82f6",
  "#6366f1",
  "#a855f7",
  "#ec4899",
  DEFAULT_CATEGORY_COLOR,
];

const KINDS = [
  { key: "expense", label: "Spending" },
  { key: "income", label: "Income" },
] as const;

export default function CategoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: categories } = useCategories();
  const existing = id === "new" ? undefined : categories?.find((item) => item.id === Number(id));
  if (id !== "new" && !existing) return <SheetClose />;
  return <Form key={id} existing={existing} categories={categories ?? []} />;
}

function Form({ existing, categories }: { existing?: Category; categories: Category[] }) {
  const add = useAddCategory();
  const update = useUpdateCategory();
  const remove = useRemoveCategory();
  const [name, setName] = useState(existing?.name ?? "");
  const [classification, setClassification] = useState<"expense" | "income">(
    existing?.classification === "income" ? "income" : "expense",
  );
  const [color, setColor] = useState(existing?.color?.trim() || DEFAULT_CATEGORY_COLOR);
  const [icon, setIcon] = useState(existing?.icon ?? "circle-dot");
  const [parentId, setParentId] = useState<number | null>(existing?.parent_id ?? null);
  const [error, setError] = useState<string | null>(null);
  const hasChildren = existing ? categories.some((item) => item.parent_id === existing.id) : false;
  const parents = categories.filter(
    (item) =>
      item.parent_id == null && item.classification === classification && item.id !== existing?.id,
  );
  const parent = parents.find((item) => item.id === parentId);

  const save = () => {
    if (!name.trim()) return setError("Give the category a name.");
    setError(null);
    const category = {
      name: name.trim(),
      classification,
      color,
      icon,
      parent_id: parent?.id ?? null,
    };
    const done = { onSuccess: () => router.back() };
    if (existing) update.mutate({ id: existing.id, category }, done);
    else add.mutate(category, done);
  };

  const confirmDelete = () =>
    Alert.alert(`Delete ${existing?.name}?`, "Its transactions are left without a category.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => existing && remove.mutate(existing.id, { onSuccess: () => router.back() }),
      },
    ]);

  return (
    <>
      <Stack.Screen options={{ title: existing ? "Category" : "New Category" }} />
      <SheetClose />
      <Screen>
        <View style={{ alignItems: "center" }}>
          <CategoryIcon category={{ color, icon }} size={72} />
        </View>
        {existing ? null : (
          <Segmented options={KINDS} value={classification} onChange={setClassification} />
        )}
        <Section>
          <FieldRow
            testID="category-name"
            label="Name"
            value={name}
            onChangeText={setName}
            placeholder="Such as Hobbies"
            maxLength={100}
          />
          {hasChildren ? null : (
            <Row
              title="Inside"
              value={parent?.name ?? "Nothing"}
              chevron
              onPress={() =>
                pick<number | null>({
                  title: "Inside",
                  value: parent?.id ?? null,
                  options: [
                    { value: null, label: "Nothing", detail: "A category of its own" },
                    ...parents.map((item) => ({
                      value: item.id,
                      label: item.name,
                      leading: <CategoryIcon category={item} size={30} />,
                    })),
                  ],
                  onSelect: setParentId,
                })
              }
            />
          )}
        </Section>
        <Section title="Colour">
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, padding: 16 }}>
            {COLORS.map((item) => (
              <Pressable
                key={item}
                accessibilityRole="button"
                accessibilityLabel={`Colour ${item}`}
                accessibilityState={{ selected: item === color }}
                onPress={() => setColor(item)}
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  backgroundColor: item,
                  borderWidth: 3,
                  borderColor: item === color ? colors.label : "transparent",
                }}
              />
            ))}
          </View>
        </Section>
        <Section title="Icon">
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, padding: 12 }}>
            {CATEGORY_ICON_NAMES.map((item) => {
              const Icon = categoryIcon(item);
              const selected = item === icon;
              return (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  accessibilityLabel={item}
                  accessibilityState={{ selected }}
                  onPress={() => setIcon(item)}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: selected ? `${color}33` : "transparent",
                  }}
                >
                  <Icon size={22} color={selected ? color : (colors.secondaryLabel as string)} />
                </Pressable>
              );
            })}
          </View>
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
          testID="save-category"
          title={existing ? "Save" : "Add Category"}
          loading={add.isPending || update.isPending}
          onPress={save}
        />
        {existing ? (
          <Button
            testID="delete-category"
            variant="destructive"
            title="Delete Category"
            onPress={confirmDelete}
          />
        ) : null}
      </Screen>
    </>
  );
}
