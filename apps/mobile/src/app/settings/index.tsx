import * as LocalAuthentication from "expo-local-authentication";
import { router } from "expo-router";
import { Stack } from "expo-router/stack";
import { Alert, Linking, Platform } from "react-native";

import { NativeSwitch } from "@/components/native-switch";
import { IconBadge, Note, Row, Screen, Section } from "@/components/ui";
import { signOut } from "@/lib/auth-client";
import { APP_VERSION, DASHBOARD_URL } from "@/lib/config";
import { toolbarIcon } from "@/lib/icons";
import { disableNotifications, enableNotifications } from "@/lib/notifications";
import { pick } from "@/lib/picker";
import { useCurrencies } from "@/lib/queries/useCurrencies";
import { useDeleteAccount, useUpdateUserSettings, useUser } from "@/lib/queries/useUser";
import { toast } from "@/lib/toast";
import { sortCurrencies } from "@/lib/utils/currencies";
import { APPEARANCE_OPTIONS, setPref, usePref } from "@/stores/prefs";
import { colors } from "@/theme/colors";

export default function Settings() {
  const { data: user } = useUser();
  const { data: currencies } = useCurrencies();
  const update = useUpdateUserSettings();
  const remove = useDeleteAccount();
  const amountsHidden = usePref("amountsHidden");
  const appearance = usePref("appearance");
  const appLock = usePref("appLock");
  const notifications = usePref("pushToken") != null;

  const toggleNotifications = async (next: boolean) => {
    if (!next) return disableNotifications();
    const problem = await enableNotifications();
    // An alert: on iOS this sheet covers the place where toasts appear.
    if (problem) Alert.alert("Notifications are still off", problem);
  };

  const toggleLock = async (next: boolean) => {
    if (!next) return setPref("appLock", false);
    const canAsk =
      (await LocalAuthentication.getEnrolledLevelAsync()) !==
      LocalAuthentication.SecurityLevel.NONE;
    if (!canAsk) {
      return Alert.alert(
        "No lock on this device",
        "Set up a passcode, Face ID or a fingerprint first.",
      );
    }
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: "Lock Guilders" });
    if (result.success) setPref("appLock", true);
  };

  const confirmSignOut = () =>
    Alert.alert("Sign out?", undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        style: "destructive",
        onPress: () => void disableNotifications().then(signOut),
      },
    ]);

  const confirmDelete = () =>
    Alert.alert(
      "Delete your account?",
      "Your accounts, transactions and everything else are deleted for good.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Everything",
          style: "destructive",
          onPress: () =>
            remove.mutate(undefined, {
              onSuccess: () => void signOut(),
              onError: (error) =>
                toast.error("Your account wasn't deleted", {
                  description: `${error.message}. Sign out and in again, then try once more.`,
                }),
            }),
        },
      ],
    );

  return (
    <>
      {Platform.OS === "ios" ? (
        <Stack.Toolbar placement="right" tintColor={colors.label}>
          <Stack.Toolbar.Button
            icon={toolbarIcon("checkmark")}
            accessibilityLabel="Done"
            onPress={() => router.back()}
          />
        </Stack.Toolbar>
      ) : null}
      <Screen>
        <Section>
          <Row
            title={user?.email ?? "Signed in"}
            subtitle="Signed in"
            leading={<IconBadge symbol="person.crop.circle" />}
          />
        </Section>

        <Section title="Money" footer="Totals and net worth are shown in this currency.">
          <Row
            testID="setting-currency"
            title="Currency"
            value={user?.currency}
            chevron
            onPress={() =>
              pick({
                title: "Currency",
                searchable: true,
                value: user?.currency,
                options: sortCurrencies(currencies).map((item) => ({
                  value: item.code,
                  label: item.code,
                  detail: item.name,
                })),
                onSelect: (currency) =>
                  update.mutate(
                    { currency },
                    {
                      onError: (error) =>
                        toast.error("That wasn't saved", { description: error.message }),
                    },
                  ),
              })
            }
          />
          <Row
            testID="setting-categories"
            title="Categories"
            chevron
            onPress={() => router.push("/settings/categories")}
          />
          <Row
            testID="setting-connections"
            title="Connections"
            chevron
            onPress={() => router.push("/settings/connections")}
          />
        </Section>

        <Section
          title="This Device"
          footer="A notification when your bank brings in new payments. It leaves the amount out while amounts are hidden."
        >
          <Row
            testID="setting-appearance"
            title="Appearance"
            value={APPEARANCE_OPTIONS.find((item) => item.key === appearance)?.label}
            chevron
            onPress={() =>
              pick({
                title: "Appearance",
                value: appearance,
                options: APPEARANCE_OPTIONS.map((item) => ({ value: item.key, label: item.label })),
                onSelect: (value) => setPref("appearance", value),
              })
            }
          />
          <Row
            title="Hide Amounts"
            trailing={
              <NativeSwitch
                value={amountsHidden}
                onValueChange={(value) => setPref("amountsHidden", value)}
              />
            }
          />
          <Row
            testID="setting-notifications"
            title="Notifications"
            trailing={
              <NativeSwitch
                value={notifications}
                onValueChange={(value) => void toggleNotifications(value)}
              />
            }
          />
          <Row
            title={Platform.OS === "ios" ? "Require Face ID" : "Require Unlock"}
            trailing={
              <NativeSwitch value={appLock} onValueChange={(value) => void toggleLock(value)} />
            }
          />
        </Section>

        <Section title="Account">
          <Row
            testID="setting-password"
            title="Change Password"
            chevron
            onPress={() => router.push("/settings/password")}
          />
          <Row
            title="Open Web Dashboard"
            titleStyle={{ color: colors.accent }}
            onPress={() => void Linking.openURL(DASHBOARD_URL)}
          />
          <Row testID="sign-out" title="Sign Out" destructive onPress={confirmSignOut} />
        </Section>

        <Section footer="Importing statements, rules, bank connections and MCP for assistants are on the web dashboard.">
          <Row testID="delete-account" title="Delete Account" destructive onPress={confirmDelete} />
        </Section>
        <Note style={{ textAlign: "center" }}>Guilders {APP_VERSION}</Note>
      </Screen>
    </>
  );
}
