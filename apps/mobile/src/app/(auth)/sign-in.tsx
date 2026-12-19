import { router } from "expo-router";
import { useRef, useState } from "react";
import type { TextInputInstance } from "react-native";

import { AuthForm, FormError } from "@/components/auth-form";
import { Button, Card, Divider, Input } from "@/components/ui";
import { authClient, reachable } from "@/lib/auth-client";

export default function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const passwordField = useRef<TextInputInstance>(null);

  const signIn = async () => {
    if (!email.trim() || !password) {
      setError("Fill in your email and password.");
      return;
    }
    setError(null);
    setLoading(true);
    const result = await reachable(
      authClient.signIn.email({ email: email.trim().toLowerCase(), password }),
    );
    setLoading(false);
    if (result.error) {
      setError(result.error.message ?? "That didn't work. Check your email and password.");
      return;
    }
    if (result.data && "twoFactorRedirect" in result.data && result.data.twoFactorRedirect) {
      router.push("/(auth)/two-factor");
    }
  };

  return (
    <AuthForm logo title="Guilders" message="Sign in to see your money in one place.">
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
          textContentType="username"
          returnKeyType="next"
          onSubmitEditing={() => passwordField.current?.focus()}
        />
        <Divider />
        <Input
          ref={passwordField}
          testID="password"
          value={password}
          onChangeText={setPassword}
          placeholder="Password"
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={signIn}
        />
      </Card>
      <FormError message={error} />
      <Button testID="sign-in" title="Sign In" onPress={signIn} loading={loading} />
      <Button
        title="Forgot password?"
        variant="plain"
        onPress={() => router.push({ pathname: "/(auth)/forgot-password", params: { email } })}
      />
      <Button
        testID="create-account"
        title="Create an account"
        variant="tinted"
        onPress={() => router.push("/(auth)/sign-up")}
      />
    </AuthForm>
  );
}
