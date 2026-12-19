import { useRouter, type Href } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { SymbolView } from "@/components/symbol";
import { colors } from "@/theme/colors";

interface SettingsLinkRowProps {
  label: string;
  value: string;
  /** Settings screen file name, e.g. `appearance`. */
  page?: string;
  /** Custom action instead of opening `page`. */
  onPress?: () => void;
  showDivider?: boolean;
}

export function SettingsLinkRow({
  label,
  value,
  page,
  onPress,
  showDivider = false,
}: SettingsLinkRowProps) {
  const router = useRouter();
  const href = /* SAFETY: every `page` is a file in app/settings. */ `/settings/${page}` as Href;

  return (
    <View>
      {showDivider ? (
        <View
          style={{
            height: 1,
            backgroundColor: colors.separator,
          }}
        />
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={onPress ?? (() => router.push(href))}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          minHeight: 44,
          opacity: pressed ? 0.65 : 1,
        })}
      >
        <Text
          numberOfLines={1}
          style={{ flex: 1, fontSize: 17, color: colors.label, marginRight: 12 }}
        >
          {label}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 0, gap: 6 }}>
          <Text style={{ fontSize: 17, color: colors.secondaryLabel }}>{value}</Text>
          <View style={{ width: 11, height: 14, alignItems: "center", justifyContent: "center" }}>
            <SymbolView
              name="chevron.right"
              size={13}
              weight="semibold"
              tintColor={colors.secondaryLabel as string}
            />
          </View>
        </View>
      </Pressable>
    </View>
  );
}
