import type { SpendingPace } from "@guilders/api/types";

import { Money } from "@/components/money";
import { Note } from "@/components/ui";
import { addMonths, formatMonth, today } from "@/lib/date-range";
import { colors } from "@/theme/colors";

/** How spending compares with the month before, on the same day of the month. */
export function PaceNote({ pace, month }: { pace: SpendingPace; month: string }) {
  const day = pace.month.length - 1;
  const before = pace.previous[Math.min(day, pace.previous.length - 1)];
  if (day < 0 || before == null || before <= 0) return null;
  const gap = pace.month[day]! - before;
  const isNow = month === today().slice(0, 7);
  const than = isNow
    ? `by this day in ${formatMonth(addMonths(month, -1))}`
    : `in ${formatMonth(addMonths(month, -1))}`;
  if (Math.abs(gap) < 1) return <Note style={{ fontSize: 13 }}>The same as {than}</Note>;
  return (
    <Note style={{ fontSize: 13 }}>
      <Money
        value={Math.abs(gap)}
        currency={pace.currency}
        cents={false}
        style={{
          fontSize: 13,
          fontWeight: "600",
          color: gap > 0 ? colors.attention : colors.positive,
        }}
      />{" "}
      {gap > 0 ? "more" : "less"} spent than {than}
    </Note>
  );
}
