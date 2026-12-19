import * as Haptics from "expo-haptics";
import { useSyncExternalStore } from "react";
import { Alert } from "react-native";

type Action = { label: string; onClick: () => void };

export type ToastOptions = {
  description?: string;
  duration?: number;
  action?: Action;
  cancel?: Action;
  onAutoClose?: () => void;
  onDismiss?: () => void;
};

export type ShownToast = ToastOptions & { id: number; message: string };

let shown: ShownToast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let nextId = 1;
const listeners = new Set<() => void>();

function set(next: ShownToast | null) {
  shown = next;
  for (const listener of listeners) listener();
}

function show(message: string, options: ToastOptions = {}): number {
  clearTimeout(timer);
  shown?.onDismiss?.();
  const id = nextId++;
  set({ ...options, id, message });
  timer = setTimeout(
    () => {
      if (shown?.id !== id) return;
      options.onAutoClose?.();
      set(null);
    },
    options.duration ?? (options.action ? 6000 : 2500),
  );
  return id;
}

/**
 * The messages the web dashboard shows with sonner, said the way a phone does: a short line at the
 * bottom for what worked, and an alert for what didn't, so it is seen above any sheet.
 */
export const toast = Object.assign(show, {
  success(message: string, options?: ToastOptions) {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    return show(message, options);
  },
  error(message: string, options?: ToastOptions) {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    Alert.alert(message, options?.description);
    return 0;
  },
  dismiss(id?: number) {
    if (id != null && shown?.id !== id) return;
    clearTimeout(timer);
    shown?.onDismiss?.();
    set(null);
  },
});

export function useToast(): ShownToast | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => shown,
  );
}
