import { CalendarSync, ChartPie, Goal, House, Landmark, ReceiptText } from "lucide-react";

/** `key` opens the page after pressing G. */
export const NAVIGATION = [
  { label: "Home", to: "/", icon: House, key: "h" },
  { label: "Transactions", to: "/transactions", icon: ReceiptText, key: "t" },
  { label: "Analysis", to: "/analysis", icon: ChartPie, key: "n" },
  { label: "Budgets", to: "/budgets", icon: Goal, key: "b" },
  { label: "Recurring", to: "/recurring", icon: CalendarSync, key: "r" },
  { label: "Accounts", to: "/accounts", icon: Landmark, key: "a" },
] as const;

export const SETTINGS_PAGES = [
  { label: "Account", to: "/settings/account" },
  { label: "Security", to: "/settings/security" },
  { label: "Connections", to: "/settings/connections" },
  { label: "Categories", to: "/settings/categories" },
  { label: "Merchants", to: "/settings/merchants" },
  { label: "Rules", to: "/settings/rules" },
  { label: "Developer", to: "/settings/developer" },
] as const;
