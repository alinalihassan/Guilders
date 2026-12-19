import { Image } from "expo-image";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Bitcoin,
  CarFront,
  ChartCandlestick,
  ChartLine,
  CreditCard,
  HandCoins,
  House,
  Landmark,
  type LucideIcon,
  Percent,
  ReceiptText,
} from "lucide-react-native";
import { createElement, type ReactNode, useState } from "react";
import { Text, View } from "react-native";

import type { AccountSubtype } from "@/lib/account-types";
import { categoryIcon } from "@/lib/category-icons";
import { DEFAULT_CATEGORY_COLOR } from "@/lib/config";
import { colors } from "@/theme/colors";

function Disc({ size, color, children }: { size: number; color?: string; children: ReactNode }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: color ?? colors.fill,
      }}
    >
      {children}
    </View>
  );
}

/** A shop's logo, or its first letter when it has none. */
export function MerchantLogo({
  name,
  logoUrl,
  size = 36,
  disc,
  fallback,
}: {
  name: string;
  logoUrl?: string | null;
  size?: number;
  /** The colour behind what is shown without a logo. */
  disc?: string;
  /** Shown without a logo, in place of the first letter. */
  fallback?: ReactNode;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (logoUrl && failed !== logoUrl) {
    return (
      <Image
        source={logoUrl}
        recyclingKey={logoUrl}
        onError={() => setFailed(logoUrl)}
        contentFit="cover"
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#ffffff" }}
      />
    );
  }
  if (fallback) return fallback;
  return (
    <Disc size={size} color={disc}>
      <Text style={{ fontSize: size * 0.42, fontWeight: "600", color: colors.secondaryLabel }}>
        {name.match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? "?"}
      </Text>
    </Disc>
  );
}

const INTEREST = /^(interest|rente|creditrente)\b/i;
const COSTS = /^(broker|bank|account|service|custody)\s+(fees?|costs?)\b/i;

type LogoItem = {
  amount: string;
  kind: string;
  image: string | null;
  description: string;
  title: string;
  merchant?: { logo_url: string | null } | null;
};

/** For money that moves without a shop or a company in it. */
function iconFor({ kind, amount, description }: LogoItem): LucideIcon | null {
  if (/^deposit\b/i.test(description)) return ArrowDownToLine;
  if (/^withdrawal\b/i.test(description)) return ArrowUpFromLine;
  if (INTEREST.test(description)) return Percent;
  if (COSTS.test(description) && Number(amount) < 0) return ReceiptText;
  return kind === "transfer" ? ArrowLeftRight : null;
}

/** The share it is about, the shop, or a sign for what happened. */
export function TransactionLogo({
  item,
  size = 36,
  disc,
}: {
  item: LogoItem;
  size?: number;
  disc?: string;
}) {
  const Icon = iconFor(item);
  return (
    <MerchantLogo
      name={item.title}
      logoUrl={item.image ?? item.merchant?.logo_url}
      size={size}
      disc={disc}
      fallback={
        Icon ? (
          <Disc size={size} color={disc}>
            {createElement(Icon, { size: size * 0.45, color: colors.secondaryLabel as string })}
          </Disc>
        ) : undefined
      }
    />
  );
}

const ACCOUNT_ICONS: Record<AccountSubtype, LucideIcon> = {
  depository: Landmark,
  brokerage: ChartCandlestick,
  crypto: Bitcoin,
  property: House,
  vehicle: CarFront,
  creditcard: CreditCard,
  loan: HandCoins,
  stock: ChartLine,
};

export function AccountIcon({
  account,
  size = 36,
  disc,
}: {
  account: { image: string | null; subtype: string };
  size?: number;
  disc?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (account.image && failed !== account.image) {
    return (
      <Image
        source={account.image}
        recyclingKey={account.image}
        onError={() => setFailed(account.image)}
        contentFit="cover"
        // Many logos are drawn in black.
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#ffffff" }}
      />
    );
  }
  const Icon = ACCOUNT_ICONS[account.subtype as AccountSubtype] ?? Landmark;
  return (
    <Disc size={size} color={disc}>
      <Icon size={size * 0.5} color={colors.secondaryLabel as string} />
    </Disc>
  );
}

/** A category's icon on a soft spot of its own colour. */
export function CategoryIcon({
  category,
  size = 36,
  bare = false,
}: {
  category?: { color?: string | null; icon?: string | null } | null;
  size?: number;
  /** Without the spot, where something else goes around it already, such as a ring. */
  bare?: boolean;
}) {
  const color = category?.color?.trim() || DEFAULT_CATEGORY_COLOR;
  if (bare) return createElement(categoryIcon(category?.icon), { size, color, strokeWidth: 2 });
  return (
    <Disc size={size} color={`${color.slice(0, 7)}26`}>
      {createElement(categoryIcon(category?.icon), { size: size * 0.5, color, strokeWidth: 2 })}
    </Disc>
  );
}

/** The company's logo, or else what kind of payment it is. */
export function RecurringLogo({
  merchant,
  category,
  size = 36,
}: {
  merchant?: { name: string; logo_url: string | null } | null;
  category?: { color?: string | null; icon?: string | null } | null;
  size?: number;
}) {
  return (
    <MerchantLogo
      name={merchant?.name ?? ""}
      logoUrl={merchant?.logo_url}
      size={size}
      fallback={category ? <CategoryIcon category={category} size={size} /> : undefined}
    />
  );
}
