import { router } from "expo-router";
import { Stack } from "expo-router/stack";
import { useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";

import { EmptyState } from "@/components/empty-state";
import { SheetClose } from "@/components/sheet";
import { SymbolView } from "@/components/symbol";
import { Input } from "@/components/ui";
import { currentPicker } from "@/lib/picker";
import { colors, RADIUS } from "@/theme/colors";

/** A list to choose one thing from. Opened with `pick()`. */
export default function Picker() {
  // Kept for as long as the screen is: closing must not empty the list while it slides away.
  const [request] = useState(currentPicker);
  const [query, setQuery] = useState("");
  if (!request) return null;
  const words = query.trim().toLowerCase();
  const options = words
    ? request.options.filter((option) =>
        `${option.label} ${option.detail ?? ""}`.toLowerCase().includes(words),
      )
    : request.options;

  return (
    <>
      <Stack.Screen options={{ title: request.title }} />
      <SheetClose />
      <FlatList
        data={options}
        keyExtractor={(option, index) => `${String(option.value)}-${index}`}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        style={{ flex: 1, backgroundColor: colors.groupedBackground }}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        ListHeaderComponent={
          request.searchable ? (
            <View
              style={{
                marginBottom: 16,
                borderRadius: RADIUS,
                borderCurve: "continuous",
                backgroundColor: colors.groupedCard,
              }}
            >
              <Input
                testID="picker-search"
                value={query}
                onChangeText={setQuery}
                placeholder="Search"
                autoCorrect={false}
                clearButtonMode="while-editing"
                returnKeyType="search"
              />
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          <EmptyState symbol="magnifyingglass" title="Nothing found" style={{ paddingTop: 60 }} />
        }
        renderItem={({ item, index }) => {
          const selected = item.value === request.value;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected }}
              android_ripple={{ color: colors.fill as string }}
              onPress={() => {
                router.back();
                request.onSelect(item.value);
              }}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                minHeight: 50,
                paddingVertical: 8,
                paddingRight: 16,
                paddingLeft: 16 + (item.depth ?? 0) * 22,
                backgroundColor: pressed ? colors.fill : colors.groupedCard,
                borderTopLeftRadius: index === 0 ? RADIUS : 0,
                borderTopRightRadius: index === 0 ? RADIUS : 0,
                borderBottomLeftRadius: index === options.length - 1 ? RADIUS : 0,
                borderBottomRightRadius: index === options.length - 1 ? RADIUS : 0,
              })}
            >
              {item.leading}
              <View style={{ flex: 1, gap: 1 }}>
                <Text numberOfLines={1} style={{ fontSize: 17, color: colors.label }}>
                  {item.label}
                </Text>
                {item.detail ? (
                  <Text numberOfLines={1} style={{ fontSize: 14, color: colors.secondaryLabel }}>
                    {item.detail}
                  </Text>
                ) : null}
              </View>
              {selected ? (
                <SymbolView
                  name="checkmark"
                  size={16}
                  weight="semibold"
                  tintColor={colors.accent as string}
                />
              ) : null}
            </Pressable>
          );
        }}
      />
    </>
  );
}
