import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { AuthForm, FormError } from "@/components/auth-form";
import { Button, Card, Input } from "@/components/ui";
import { authClient, reachable } from "@/lib/auth-client";
import { DASHBOARD_URL } from "@/lib/config";

export default function ForgotPassword() {
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? "");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const send = async () => {
    const address = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      setError("Fill in your email address.");
      return;
    }
    setError(null);
    setLoading(true);
    const result = await reachable(
      authClient.requestPasswordReset({ email: address, redirectTo: `${DASHBOARD_URL}/recovery` }),
    );
    setLoading(false);
    if (result.error) setError(result.error.message ?? "The link couldn't be sent. Try again.");
    else setSent(true);
  };

  if (sent) {
    return (
      <AuthForm
        title="Check your email"
        message={`If ${email.trim()} has an account, a link to choose a new password is on its way.`}
      >
        <Button title="Back to Sign In" onPress={() => router.back()} />
      </AuthForm>
    );
  }
  return (
    <AuthForm title="Forgot password" message="We'll email you a link to choose a new one.">
      <Card>
        <Input
          testID="email"
          value={email}
          onChangeText={setEmail}
          placeholder="Email"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          returnKeyType="send"
          autoFocus
          onSubmitEditing={send}
        />
      </Card>
      <FormError message={error} />
      <Button title="Send Link" onPress={send} loading={loading} />
    </AuthForm>
  );
}
