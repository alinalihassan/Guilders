import { type ReactNode, useState } from "react";
import { Text, View } from "react-native";

import { LineChart, type Point } from "@/components/charts";
import { Money } from "@/components/money";
import { Segmented } from "@/components/segmented";
import { Skeleton } from "@/components/skeleton";
import { Card } from "@/components/ui";
import { formatDay, today } from "@/lib/date-range";
import { formatPercent } from "@/lib/money";
import {
  type Period,
  PERIODS,
  periodPastLabel,
  useBalanceHistory,
  useNetWorthHistory,
} from "@/lib/queries/useBalanceHistory";
import { chartColors, colors } from "@/theme/colors";

const PERIOD_OPTIONS = PERIODS.map((key) => ({ key, label: key === "ALL" ? "All" : key }));

/** A balance in large type with its history underneath. Without an account it shows net worth. */
export function BalanceCard({
  accountId,
  value,
  currency,
  caption,
  hero = false,
  children,
}: {
  accountId?: number;
  value: number | undefined;
  currency: string;
  caption: string;
  /** Straight on the page instead of in a card, with the chart from edge to edge. */
  hero?: boolean;
  children?: ReactNode;
}) {
  const [period, setPeriod] = useState<Period>("3M");
  const [scrubbed, setScrubbed] = useState<Point | null>(null);
  const account = useBalanceHistory(accountId, period);
  const netWorth = useNetWorthHistory(accountId ? undefined : period);
  const { data, isLoading } = accountId ? account : netWorth;

  const points: Point[] = (data ?? []).map((item) => ({
    date: item.date.slice(0, 10),
    value: Number(item.balance),
  }));
  if (value != null && points.length) {
    if (points.at(-1)?.date === today()) points.pop();
    points.push({ date: today(), value });
  }
  const first = points[0]?.value;
  const shown = scrubbed?.value ?? value;
  const change = first != null && shown != null ? shown - first : 0;

  const noChange = Math.abs(change) < 0.005;
  // Coming from next to nothing, a percentage only says that it was next to nothing.
  const percent =
    first != null && first > 0 && change / first < 10 ? ` (${formatPercent(change / first)})` : "";
  const since = scrubbed ? "since the start" : `over the ${periodPastLabel(period)}`;
  const empty = (
    <View
      style={{
        height: 110,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 24,
        borderRadius: 12,
        backgroundColor: colors.fill,
      }}
    >
      <Text style={{ fontSize: 15, color: colors.secondaryLabel, textAlign: "center" }}>
        The history builds up from today. Come back tomorrow for the first line.
      </Text>
    </View>
  );

  if (hero) {
    const moved = change > 0 ? colors.positive : colors.destructive;
    return (
      <View style={{ gap: 12 }}>
        <View style={{ gap: 4, paddingHorizontal: 4 }}>
          {shown == null ? (
            <Skeleton width={200} height={48} />
          ) : (
            <Money
              value={shown}
              currency={currency}
              cents={false}
              adjustsFontSizeToFit
              numberOfLines={1}
              style={{
                fontSize: 44,
                lineHeight: 48,
                fontWeight: "700",
                letterSpacing: -1.2,
              }}
            />
          )}
          <View style={{ flexDirection: "row", flexWrap: "wrap", minHeight: 20 }}>
            {/* Only the day under the finger is said: the number on Home needs no name. */}
            {scrubbed ? (
              <Text style={{ fontSize: 15, color: colors.secondaryLabel }}>
                {formatDay(scrubbed.date, { weekday: true })} ·{" "}
              </Text>
            ) : null}
            {points.length > 1 ? (
              noChange ? (
                <Text style={{ fontSize: 15, color: colors.secondaryLabel }}>No change</Text>
              ) : (
                <>
                  <Text style={{ fontSize: 15, fontWeight: "600", color: moved }}>
                    {change > 0 ? "▲ " : "▼ "}
                  </Text>
                  <Money
                    value={Math.abs(change)}
                    currency={currency}
                    cents={false}
                    style={{ fontSize: 15, fontWeight: "600", color: moved }}
                  />
                  <Text style={{ fontSize: 15, fontWeight: "600", color: moved }}>{percent}</Text>
                </>
              )
            ) : null}
          </View>
        </View>
        {points.length > 1 ? (
          <View style={{ marginHorizontal: -16 }}>
            <LineChart
              points={points}
              height={190}
              color={chartColors().ink}
              onScrub={setScrubbed}
            />
          </View>
        ) : isLoading ? (
          <Skeleton height={190} />
        ) : (
          empty
        )}
        <Segmented options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />
        {children}
      </View>
    );
  }

  return (
    <Card style={{ padding: 16, gap: 14 }}>
      <View style={{ gap: 4 }}>
        <Text style={{ fontSize: 15, color: colors.secondaryLabel }}>
          {scrubbed ? formatDay(scrubbed.date, { weekday: true }) : caption}
        </Text>
        {shown == null ? (
          <Skeleton width={190} height={40} />
        ) : (
          <Money
            value={shown}
            currency={currency}
            adjustsFontSizeToFit
            numberOfLines={1}
            style={{ fontSize: 38, fontWeight: "700", letterSpacing: -0.5 }}
          />
        )}
        <View style={{ flexDirection: "row", flexWrap: "wrap", minHeight: 20 }}>
          {points.length > 1 ? (
            noChange ? (
              <Text style={{ fontSize: 15, color: colors.secondaryLabel }}>No change {since}</Text>
            ) : (
              <>
                <Money
                  value={change}
                  currency={currency}
                  signed
                  style={{ fontSize: 15, fontWeight: "600" }}
                />
                <Text style={{ fontSize: 15, color: colors.secondaryLabel }}>
                  {percent} {since}
                </Text>
              </>
            )
          ) : null}
        </View>
      </View>
      {points.length > 1 ? (
        <LineChart points={points} onScrub={setScrubbed} />
      ) : isLoading ? (
        <Skeleton height={170} />
      ) : (
        empty
      )}
      <Segmented options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />
      {children}
    </Card>
  );
}
