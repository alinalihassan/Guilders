import { router } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";

import { Button, Input, Screen, Section } from "@/components/ui";
import { authClient, reachable } from "@/lib/auth-client";
import { toast } from "@/lib/toast";
import { colors } from "@/theme/colors";

export default function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (next.length < 8) return setError("Use at least 8 characters for the new password.");
    setBusy(true);
    setError(null);
    const { error: failure } = await reachable(
      authClient.changePassword({
        currentPassword: current,
        newPassword: next,
        revokeOtherSessions: true,
      }),
    );
    setBusy(false);
    if (failure)
      return setError(failure.message ?? "That didn't work. Check your current password.");
    toast.success("Password changed");
    router.back();
  };

  return (
    <Screen>
      <Section footer="Other devices are signed out when the password changes.">
        <Input
          testID="current-password"
          value={current}
          onChangeText={setCurrent}
          placeholder="Current password"
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
        />
        <Input
          testID="new-password"
          value={next}
          onChangeText={setNext}
          placeholder="New password"
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
        />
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
        testID="save-password"
        title="Change Password"
        loading={busy}
        disabled={!current || !next}
        onPress={() => void save()}
      />
    </Screen>
  );
}
