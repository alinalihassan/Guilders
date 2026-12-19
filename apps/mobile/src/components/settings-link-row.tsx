import { useRouter, type Href } from "expo-router";
import { Pressable, Text } from "react-native";

import { platformTitle } from "@/lib/stack-header";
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

/** Android: Material list item — title over the current value, ripple, no chevron. */
export function SettingsLinkRow({ label, value, page, onPress }: SettingsLinkRowProps) {
  const router = useRouter();
  const href = /* SAFETY: every `page` is a file in app/settings. */ `/settings/${page}` as Href;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress ?? (() => router.push(href))}
      android_ripple={{ color: colors.fill }}
      style={{
        marginHorizontal: -14,
        paddingHorizontal: 14,
        paddingVertical: 12,
        gap: 2,
        minHeight: 56,
        justifyContent: "center",
      }}
    >
      <Text style={{ fontSize: 16, color: colors.label }}>{platformTitle(label)}</Text>
      {value ? <Text style={{ fontSize: 14, color: colors.secondaryLabel }}>{value}</Text> : null}
    </Pressable>
  );
}
