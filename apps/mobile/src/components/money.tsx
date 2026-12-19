import { Text, type TextProps } from "react-native";

import { formatMoney, maskedMoney, type MoneyFormat } from "@/lib/money";
import { usePref } from "@/stores/prefs";
import { colors } from "@/theme/colors";

type MoneyProps = TextProps & {
  value: number | string;
  currency: string;
  /** Show a plus and colour money coming in. */
  signed?: boolean;
  cents?: MoneyFormat["cents"];
};

/** An amount of money. Every amount on screen goes through here, so "hide amounts" hides them all. */
export function Money({
  value,
  currency,
  signed = false,
  cents = true,
  style,
  ...rest
}: MoneyProps) {
  const hidden = usePref("amountsHidden");
  const amount = Number(value) || 0;
  return (
    <Text
      {...rest}
      accessibilityLabel={hidden ? "Amount hidden" : undefined}
      style={[
        { fontVariant: ["tabular-nums"], color: colors.label },
        style,
        signed && amount > 0 && !hidden ? { color: colors.positive } : null,
      ]}
    >
      {hidden ? maskedMoney(currency) : formatMoney(amount, currency, { cents, sign: signed })}
    </Text>
  );
}

/** For places that need a string, such as chart labels. */
export function useMoneyText() {
  const hidden = usePref("amountsHidden");
  return (amount: number, currency: string, format?: MoneyFormat) =>
    hidden ? maskedMoney(currency) : formatMoney(amount, currency, format);
}
