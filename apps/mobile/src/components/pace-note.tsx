import type { SpendingPace } from "@guilders/api/types";

import { Money } from "@/components/money";
import { Note } from "@/components/ui";
import { addMonths, formatMonth, today } from "@/lib/date-range";
import { colors } from "@/theme/colors";

/**
 * How spending compares with the month before. A month that is still going is compared with the
 * month before up to this day and time, or it would always look like less.
 */
export function PaceNote({ pace, month }: { pace: SpendingPace; month: string }) {
  const isNow = month === today().slice(0, 7);
  const day = (isNow ? Number(today().slice(8)) : pace.month.length) - 1;
  const before =
    (isNow ? pace.previous_so_far : null) ?? pace.previous[Math.min(day, pace.previous.length - 1)];
  if (day < 0 || before == null || (pace.previous.at(-1) ?? 0) <= 0) return null;
  const gap = pace.month[day]! - before;
  const than = isNow
    ? `at this point in ${formatMonth(addMonths(month, -1))}`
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
