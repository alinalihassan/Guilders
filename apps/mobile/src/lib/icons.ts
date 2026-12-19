import type { SFSymbol } from "expo-symbols";
import { type ImageSourcePropType, Platform } from "react-native";

/** SF Symbol → Material Symbol, so one icon name works on iOS and Android. */
export const MATERIAL_SYMBOL = {
  "arrow.left.arrow.right": "swap_horiz",
  "arrow.triangle.2.circlepath": "sync",
  "arrow.up.right": "open_in_new",
  banknote: "payments",
  "building.columns": "account_balance",
  calendar: "calendar_today",
  "chart.bar": "bar_chart",
  "chart.pie": "pie_chart",
  checkmark: "check",
  "checkmark.circle": "check_circle",
  "chevron.left": "chevron_left",
  "chevron.right": "chevron_right",
  circle: "circle",
  ellipsis: "more_vert",
  envelope: "mail",
  "exclamationmark.triangle": "warning",
  eye: "visibility",
  "eye.slash": "visibility_off",
  faceid: "fingerprint",
  folder: "folder",
  gearshape: "settings",
  globe: "public",
  "info.circle": "info",
  key: "key",
  "line.3.horizontal.decrease": "filter_list",
  link: "link",
  lock: "lock",
  magnifyingglass: "search",
  paintbrush: "palette",
  pencil: "edit",
  "person.crop.circle": "account_circle",
  plus: "add",
  "rectangle.portrait.and.arrow.right": "logout",
  repeat: "repeat",
  tag: "sell",
  trash: "delete",
  tray: "inbox",
  "wifi.slash": "wifi_off",
  xmark: "close",
} as const;

export type AppSymbol = keyof typeof MATERIAL_SYMBOL;

type MaterialName = (typeof MATERIAL_SYMBOL)[AppSymbol];

// Only the icons a toolbar uses. Metro bundles each XML as an asset on Android.
const XML: Partial<Record<MaterialName, ImageSourcePropType>> =
  Platform.OS === "android"
    ? {
        add: require("@expo/material-symbols/add.xml"),
        check: require("@expo/material-symbols/check.xml"),
        close: require("@expo/material-symbols/close.xml"),
        delete: require("@expo/material-symbols/delete.xml"),
        edit: require("@expo/material-symbols/edit.xml"),
        filter_list: require("@expo/material-symbols/filter_list.xml"),
        more_vert: require("@expo/material-symbols/more_vert.xml"),
        settings: require("@expo/material-symbols/settings.xml"),
        sync: require("@expo/material-symbols/sync.xml"),
        visibility: require("@expo/material-symbols/visibility.xml"),
        visibility_off: require("@expo/material-symbols/visibility_off.xml"),
        account_circle: require("@expo/material-symbols/account_circle.xml"),
        repeat: require("@expo/material-symbols/repeat.xml"),
        check_circle: require("@expo/material-symbols/check_circle.xml"),
      }
    : {};

/** `Stack.Toolbar` icon: the SF Symbol on iOS, the matching Material Symbol asset on Android. */
export function toolbarIcon(sf: AppSymbol): SFSymbol | ImageSourcePropType {
  // SAFETY: every icon a toolbar uses has an XML entry above, and keys are SF Symbol names.
  return Platform.OS === "android"
    ? (XML[MATERIAL_SYMBOL[sf]] as ImageSourcePropType)
    : (sf as SFSymbol);
}
