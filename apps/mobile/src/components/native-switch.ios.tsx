import { Host, Toggle } from "@expo/ui/swift-ui";
import { disabled as disabledModifier, labelsHidden } from "@expo/ui/swift-ui/modifiers";

import { useColorScheme } from "@/hooks/use-color-scheme";

import type { NativeSwitchProps } from "./native-switch";

/** SwiftUI toggle: RN's Switch sits high on iOS 26 (its native frame outgrew the RN box). */
export function NativeSwitch({ value, onValueChange, disabled = false }: NativeSwitchProps) {
  const scheme = useColorScheme();
  return (
    <Host matchContents colorScheme={scheme}>
      <Toggle
        isOn={value}
        onIsOnChange={onValueChange}
        modifiers={[labelsHidden(), disabledModifier(disabled)]}
      />
    </Host>
  );
}
