import { SegmentedControl } from "@expo/ui/community/segmented-control";
import type { StyleProp, ViewStyle } from "react-native";

import { useColorScheme } from "@/hooks/use-color-scheme";

type SegmentedProps<T extends string> = {
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
};

/** One of a few, side by side: the system's own control on each platform. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  style,
}: SegmentedProps<T>) {
  const scheme = useColorScheme();
  return (
    <SegmentedControl
      appearance={scheme}
      values={options.map((option) => option.label)}
      selectedIndex={Math.max(
        0,
        options.findIndex((option) => option.key === value),
      )}
      onChange={({ nativeEvent }) => {
        const next = options[nativeEvent.selectedSegmentIndex];
        if (next && next.key !== value) onChange(next.key);
      }}
      style={[{ height: 36 }, style]}
    />
  );
}
