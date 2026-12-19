import "@/lib/polyfills";
import { QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router/react-navigation";
import { Stack } from "expo-router/stack";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { AppLock } from "@/components/app-lock";
import { Toaster } from "@/components/toaster";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useSession } from "@/lib/auth-client";
import { useNotifications } from "@/lib/notifications";
import { queryClient } from "@/lib/query-client";
import { stackSubheader, useModalContentStyle } from "@/lib/stack-header";
import { usePrefsLoaded } from "@/stores/prefs";
import { colors } from "@/theme/colors";

/** Mounted only while signed in. */
function Notifications() {
  useNotifications();
  return null;
}

function RootNavigation() {
  const colorScheme = useColorScheme();
  const { data: session, isPending } = useSession();
  const prefsLoaded = usePrefsLoaded();
  const contentStyle = useModalContentStyle(colors.groupedBackground);
  const signedIn = Boolean(session);
  // A sheet with its own title bar, for adding and editing.
  const sheet = {
    ...stackSubheader(),
    headerShown: true,
    presentation: "modal",
    contentStyle,
  } as const;

  // Only the first load waits: later refetches must not take the screens away.
  if ((isPending && !session) || !prefsLoaded) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.systemBackground,
        }}
      >
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(app)" options={{ animation: "none" }} />
          {/* Draws its own way in, over the page it was opened from. */}
          <Stack.Screen
            name="transaction/new"
            options={{
              presentation: "transparentModal",
              animation: "none",
              contentStyle: { backgroundColor: "transparent" },
            }}
          />
          <Stack.Screen name="transaction/[id]" options={{ ...sheet, title: "Transaction" }} />
          <Stack.Screen name="account/new" options={{ ...sheet, title: "New Account" }} />
          <Stack.Screen name="account/edit/[id]" options={{ ...sheet, title: "Edit Account" }} />
          <Stack.Screen name="category/[id]" options={{ ...sheet, title: "Category" }} />
          <Stack.Screen name="recurring/[key]" options={{ ...sheet, title: "Recurring" }} />
          {/* On iOS a full-screen modal would ignore its own status bar. */}
          <Stack.Screen
            name="budget/[id]"
            options={{
              presentation: "transparentModal",
              animation: "slide_from_bottom",
              headerShown: false,
            }}
          />
          <Stack.Screen name="review" options={{ ...sheet, title: "Review" }} />
          <Stack.Screen name="picker" options={{ ...sheet, title: "" }} />
          <Stack.Screen name="settings" options={{ presentation: "modal" }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" options={{ animation: "none" }} />
        </Stack.Protected>
      </Stack>
      {signedIn ? <Notifications /> : null}
      {signedIn ? <AppLock /> : null}
    </ThemeProvider>
  );
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        <RootNavigation />
        <Toaster />
        {/* By the app's own scheme: "auto" follows the phone's. */}
        {/* oxlint-disable-next-line react/style-prop-object -- expo-status-bar's style is a name */}
        <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
