import * as Notifications from "expo-notifications";
import { type Href, router } from "expo-router";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import { api } from "@/lib/api";
import { getPref, setPref, usePref } from "@/stores/prefs";

// A payment that comes in while the app is open is still news.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

const PLATFORM = Platform.OS === "ios" ? "ios" : "android";

/** This device's name at Expo, which passes messages on to Apple or Google. */
async function deviceToken(): Promise<string> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("payments", {
      name: "New payments",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  return (await Notifications.getExpoPushTokenAsync()).data;
}

async function register(token: string): Promise<boolean> {
  const response = await api["push-token"].$put({
    json: { token, platform: PLATFORM, show_amounts: !getPref("amountsHidden") },
  });
  return response.ok;
}

/** Asks for permission and tells the server about this device. Gives back what went wrong. */
export async function enableNotifications(): Promise<string | null> {
  const current = await Notifications.getPermissionsAsync();
  const allowed = current.granted || (await Notifications.requestPermissionsAsync()).granted;
  if (!allowed) return "Allow notifications for Guilders in your phone's settings first.";
  let token: string;
  try {
    token = await deviceToken();
  } catch {
    // A simulator, or a build without push credentials.
    return "This build of the app can't receive notifications.";
  }
  if (!(await register(token).catch(() => false))) return "Guilders couldn't be reached.";
  setPref("pushToken", token);
  return null;
}

/** Stops them for this device. Also before signing out, while the server still knows who asks. */
export async function disableNotifications(): Promise<void> {
  const token = getPref("pushToken");
  setPref("pushToken", null);
  if (token) await api["push-token"].$delete({ json: { token } }).catch(() => {});
}

function open(response: Notifications.NotificationResponse | null | undefined) {
  const url = response?.notification.request.content.data?.url;
  // Only a place in the app: the text comes from outside.
  if (typeof url === "string" && url.startsWith("/")) router.push(url as Href);
}

/**
 * While signed in: opens what a tapped notification is about, and keeps the server up to date
 * with this device, since its token can change and so can "hide amounts".
 */
export function useNotifications() {
  const token = usePref("pushToken");
  const amountsHidden = usePref("amountsHidden");
  const response = Notifications.useLastNotificationResponse();
  const opened = useRef<string>(undefined);

  useEffect(() => {
    const id = response?.notification.request.identifier;
    if (!id || opened.current === id) return;
    opened.current = id;
    open(response);
  }, [response]);

  useEffect(() => {
    if (!token) return;
    void deviceToken()
      .then(async (now) => {
        if (await register(now)) setPref("pushToken", now);
      })
      .catch(() => {});
  }, [token, amountsHidden]);
}
