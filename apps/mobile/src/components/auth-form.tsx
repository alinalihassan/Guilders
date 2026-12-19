import { Image } from "expo-image";
import type { ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "@/theme/colors";

/** The page every sign-in step shares: logo, a line about what to do, then the fields. */
export function AuthForm({
  title,
  message,
  logo = false,
  children,
}: {
  title: string;
  message?: string;
  logo?: boolean;
  children: ReactNode;
}) {
  const { top } = useSafeAreaInsets();
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: colors.groupedBackground }}
      contentContainerStyle={{ padding: 20, paddingTop: logo ? top + 48 : 12, gap: 16 }}
    >
      {logo ? (
        <View
          style={{
            alignSelf: "center",
            width: 76,
            height: 76,
            borderRadius: 18,
            borderCurve: "continuous",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "#193029",
            marginBottom: 8,
          }}
        >
          <Image
            source={require("@/assets/images/logo.png")}
            style={{ width: 46, height: 46 }}
            contentFit="contain"
          />
        </View>
      ) : null}
      <View style={{ gap: 6, marginBottom: 4 }}>
        <Text
          style={{
            fontSize: 28,
            fontWeight: "700",
            color: colors.label,
            textAlign: logo ? "center" : "left",
          }}
        >
          {title}
        </Text>
        {message ? (
          <Text
            style={{
              fontSize: 16,
              lineHeight: 22,
              color: colors.secondaryLabel,
              textAlign: logo ? "center" : "left",
            }}
          >
            {message}
          </Text>
        ) : null}
      </View>
      {children}
    </ScrollView>
  );
}

/** What went wrong, in red under the fields. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Text accessibilityRole="alert" style={{ fontSize: 15, color: colors.destructive }}>
      {message}
    </Text>
  );
}
