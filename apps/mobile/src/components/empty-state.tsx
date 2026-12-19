import { Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { SymbolView } from "@/components/symbol";
import type { AppSymbol } from "@/lib/icons";
import { colors } from "@/theme/colors";

interface EmptyStateProps {
  symbol: AppSymbol;
  title: string;
  message?: string;
  action?: { label: string; onPress: () => void };
  style?: StyleProp<ViewStyle>;
}

/** Centered icon + title + message, with an optional action (errors, empty lists, iPad detail). */
export function EmptyState({ symbol, title, message, action, style }: EmptyStateProps) {
  return (
    <View
      style={[
        { flex: 1, alignItems: "center", justifyContent: "center", padding: 40, gap: 8 },
        style,
      ]}
    >
      <SymbolView
        name={symbol}
        size={44}
        tintColor={colors.secondaryLabel as string}
        style={{ marginBottom: 4 }}
      />
      <Text style={{ fontSize: 20, fontWeight: "600", color: colors.label, textAlign: "center" }}>
        {title}
      </Text>
      {message ? (
        <Text
          style={{ fontSize: 15, color: colors.secondaryLabel, textAlign: "center", maxWidth: 320 }}
        >
          {message}
        </Text>
      ) : null}
      {action ? (
        <Pressable
          accessibilityRole="button"
          onPress={action.onPress}
          style={({ pressed }) => ({
            marginTop: 12,
            paddingHorizontal: 18,
            paddingVertical: 10,
            borderRadius: 999,
            backgroundColor: colors.fill,
            opacity: pressed ? 0.65 : 1,
          })}
        >
          <Text style={{ fontSize: 15, fontWeight: "600", color: colors.accent }}>
            {action.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
