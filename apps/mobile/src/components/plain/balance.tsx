import { useState } from "react";
import { Pressable, View } from "react-native";

import { useMoneyText } from "@/components/money";
import { formatDay, today } from "@/lib/date-range";
import {
  type Period,
  PERIODS,
  useBalanceHistory,
  useNetWorthHistory,
} from "@/lib/queries/useBalanceHistory";

import { type Point, Trend } from "./charts";
import { Headline, Under, Words } from "./kit";
import { EDGE, usePlain } from "./theme";

const CHART = 210;

/** What something is worth, and how it got there. Without an account it is everything together. */
export function Balance({
  accountId,
  name,
  value,
  currency,
  cents = false,
}: {
  accountId?: number;
  /** What the figure is of, when the page doesn't say so. */
  name?: string;
  value: number | undefined;
  currency: string;
  cents?: boolean;
}) {
  const moneyText = useMoneyText();
  const [period, setPeriod] = useState<Period>("3M");
  const [scrubbed, setScrubbed] = useState<Point | null>(null);
  const account = useBalanceHistory(accountId, period);
  const everything = useNetWorthHistory(accountId ? undefined : period);
  const { data, isLoading } = accountId ? account : everything;

  const points: Point[] = (data ?? []).map((item) => ({
    date: item.date.slice(0, 10),
    value: Number(item.balance),
  }));
  if (value != null && points.length) {
    if (points.at(-1)?.date === today()) points.pop();
    points.push({ date: today(), value });
  }
  const shown = scrubbed?.value ?? value;
  const change = points.length > 1 && shown != null ? shown - points[0]!.value : null;
  const moved =
    change == null
      ? null
      : Math.abs(change) < 0.5
        ? "No change"
        : `${change > 0 ? "↑" : "↓"} ${moneyText(Math.abs(change), currency, { cents: false })}`;
  const day = scrubbed ? formatDay(scrubbed.date) : null;

  return (
    <>
      <Headline>{shown == null ? " " : moneyText(shown, currency, { cents })}</Headline>
      {name ? <Under first={day ?? name} rest={moved} /> : <Under first={moved} rest={day} />}
      <View style={{ height: CHART, marginTop: 28 }}>
        {points.length > 1 ? (
          <Trend key={period} points={points} height={CHART} onScrub={setScrubbed} />
        ) : isLoading || value == null ? null : (
          <Words quiet style={{ paddingHorizontal: EDGE }}>
            The line starts tomorrow.
          </Words>
        )}
      </View>
      <Periods value={period} onChange={setPeriod} />
    </>
  );
}

function Periods({ value, onChange }: { value: Period; onChange: (period: Period) => void }) {
  const plain = usePlain();
  return (
    <View style={{ flexDirection: "row", paddingHorizontal: EDGE - 6, marginTop: 20 }}>
      {PERIODS.map((period) => {
        const isOpen = period === value;
        return (
          <Pressable
            key={period}
            testID={`period-${period}`}
            accessibilityRole="button"
            accessibilityState={{ selected: isOpen }}
            onPress={() => onChange(period)}
            style={{ flex: 1, alignItems: "center" }}
          >
            <View
              style={{
                height: 36,
                minWidth: 56,
                paddingHorizontal: 12,
                borderRadius: 18,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: isOpen ? plain.soft : "transparent",
              }}
            >
              <Words bold size={15} quiet={!isOpen}>
                {period === "ALL" ? "All" : period}
              </Words>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
