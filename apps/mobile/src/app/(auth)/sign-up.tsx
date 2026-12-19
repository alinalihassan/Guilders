import { useRef, useState } from "react";
import type { TextInputInstance } from "react-native";

import { AuthForm, FormError } from "@/components/auth-form";
import { Button, Card, Divider, Input, Note } from "@/components/ui";
import { authClient, reachable } from "@/lib/auth-client";

export default function SignUp() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const passwordField = useRef<TextInputInstance>(null);

  const signUp = async () => {
    const address = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      setError("Fill in your email address.");
      return;
    }
    if (password.length < 8) {
      setError("Choose a password of at least 8 characters.");
      return;
    }
    setError(null);
    setLoading(true);
    const result = await reachable(
      authClient.signUp.email({
        email: address,
        password,
        name: address.split("@")[0] ?? "User",
      }),
    );
    setLoading(false);
    // Signing up signs in, and the app opens by itself.
    if (result.error) setError(result.error.message ?? "That didn't work. Try again.");
  };

  return (
    <AuthForm title="Create an account" message="Free, and your data stays yours.">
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
          autoFocus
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
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="go"
          onSubmitEditing={signUp}
        />
      </Card>
      <Note>At least 8 characters.</Note>
      <FormError message={error} />
      <Button testID="sign-up" title="Create Account" onPress={signUp} loading={loading} />
    </AuthForm>
  );
}
