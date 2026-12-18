import { CalendarSync, ChartPie, House, Landmark, ReceiptText } from "lucide-react";

export const NAVIGATION = [
  { label: "Home", to: "/", icon: House },
  { label: "Transactions", to: "/transactions", icon: ReceiptText },
  { label: "Analysis", to: "/analysis", icon: ChartPie },
  { label: "Recurring", to: "/recurring", icon: CalendarSync },
  { label: "Accounts", to: "/accounts", icon: Landmark },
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
