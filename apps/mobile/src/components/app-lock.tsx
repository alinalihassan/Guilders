import * as LocalAuthentication from "expo-local-authentication";
import { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";

import { SymbolView } from "@/components/symbol";
import { Button } from "@/components/ui";
import { usePref } from "@/stores/prefs";
import { colors } from "@/theme/colors";

/** How long the app may be in the background before it asks again. */
const GRACE_MS = 60_000;

/**
 * Covers the app until Face ID, a fingerprint or the passcode says it's you. Only when that is
 * switched on in Settings.
 */
export function AppLock() {
  const enabled = usePref("appLock");
  const [locked, setLocked] = useState(enabled);
  const leftAt = useRef<number | null>(null);
  const asking = useRef(false);

  const unlock = async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: "Unlock Guilders",
      });
      if (result.success) setLocked(false);
    } finally {
      asking.current = false;
    }
  };

  useEffect(() => {
    if (!enabled) {
      setLocked(false);
      return;
    }
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") leftAt.current = Date.now();
      if (state === "active" && leftAt.current != null) {
        if (Date.now() - leftAt.current > GRACE_MS) setLocked(true);
        leftAt.current = null;
      }
    });
    return () => subscription.remove();
  }, [enabled]);

  useEffect(() => {
    if (locked) void unlock();
  }, [locked]);

  if (!enabled || !locked) return null;
  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        {
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          padding: 32,
          backgroundColor: colors.systemBackground,
        },
      ]}
    >
      <SymbolView name="lock" size={44} tintColor={colors.secondaryLabel as string} />
      <Text style={{ fontSize: 20, fontWeight: "600", color: colors.label }}>
        Guilders is locked
      </Text>
      <Button title="Unlock" onPress={unlock} style={{ alignSelf: "stretch" }} />
    </View>
  );
}
