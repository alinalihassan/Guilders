import { Host, Switch } from "@expo/ui/jetpack-compose";

import { useColorScheme } from "@/hooks/use-color-scheme";

export interface NativeSwitchProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
}

/** Android: Material 3 switch. */
export function NativeSwitch({ value, onValueChange, disabled = false }: NativeSwitchProps) {
  const scheme = useColorScheme();
  return (
    <Host matchContents colorScheme={scheme}>
      <Switch value={value} onCheckedChange={onValueChange} enabled={!disabled} />
    </Host>
  );
}
