import { router } from "expo-router";
import type { ReactNode } from "react";

export type PickerOption<T> = {
  value: T;
  label: string;
  detail?: string;
  /** Shown before the label: an icon or a logo. */
  leading?: ReactNode;
  /** How far in it sits, for a subcategory under its category. */
  depth?: number;
};

export type PickerRequest<T = unknown> = {
  title: string;
  options: PickerOption<T>[];
  value?: T;
  /** Show a search field above the list. */
  searchable?: boolean;
  onSelect: (value: T) => void;
};

let request: PickerRequest | null = null;

/** Opens the list screen to choose one of `options`. The choice comes back through `onSelect`. */
export function pick<T>(next: PickerRequest<T>) {
  request = next as PickerRequest;
  router.push("/picker");
}

export function currentPicker(): PickerRequest | null {
  return request;
}
