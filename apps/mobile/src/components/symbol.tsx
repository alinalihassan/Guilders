import { SymbolView as ExpoSymbolView, type SFSymbol, type SymbolViewProps } from "expo-symbols";

import { MATERIAL_SYMBOL, type AppSymbol } from "@/lib/icons";

/** `SymbolView` that also renders on Android: SF Symbol names map to Material Symbols. */
export function SymbolView({
  name,
  ...props
}: Omit<SymbolViewProps, "name"> & { name: AppSymbol }) {
  // SAFETY: AppSymbol keys are SF Symbol names.
  return (
    <ExpoSymbolView {...props} name={{ ios: name as SFSymbol, android: MATERIAL_SYMBOL[name] }} />
  );
}
