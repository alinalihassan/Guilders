import { useState } from "react";

import { AuthForm, FormError } from "@/components/auth-form";
import { Button, Card, Input } from "@/components/ui";
import { authClient, reachable } from "@/lib/auth-client";

export default function TwoFactor() {
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const verify = async () => {
    const entered = code.trim();
    if (!entered) return;
    setError(null);
    setLoading(true);
    const result = await reachable(
      backup
        ? authClient.twoFactor.verifyBackupCode({ code: entered })
        : authClient.twoFactor.verifyTotp({ code: entered.replace(/\s/g, "") }),
    );
    setLoading(false);
    if (result.error) setError(backup ? "That backup code isn't right." : "That code isn't right.");
  };

  return (
    <AuthForm
      title="Two-step verification"
      message={
        backup
          ? "Enter one of the backup codes you saved."
          : "Enter the 6-digit code from your authenticator app."
      }
    >
      <Card>
        <Input
          key={backup ? "backup" : "totp"}
          value={code}
          onChangeText={setCode}
          placeholder={backup ? "Backup code" : "123456"}
          keyboardType={backup ? "default" : "number-pad"}
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          autoFocus
          onSubmitEditing={verify}
        />
      </Card>
      <FormError message={error} />
      <Button title="Verify" onPress={verify} loading={loading} />
      <Button
        title={backup ? "Use the authenticator app" : "Use a backup code"}
        variant="plain"
        onPress={() => {
          setBackup(!backup);
          setCode("");
          setError(null);
        }}
      />
    </AuthForm>
  );
}
