import type { ListedTransaction } from "@guilders/api/types";
import { router } from "expo-router";

import { TransactionLogo } from "@/components/logos";
import { formatTime, isDateOnlyTimestamp } from "@/lib/format-time";
import { dayHeading, dayOf, type useTransactionNames } from "@/lib/transaction-names";

import { Fact } from "./kit";
import { usePlain } from "./theme";

/** One payment: who, what for, how much. */
export function Payment({
  item,
  names,
  showDay = false,
}: {
  item: ListedTransaction;
  names: ReturnType<typeof useTransactionNames>;
  /** For a list without days above it. */
  showDay?: boolean;
}) {
  const plain = usePlain();
  const isTransfer = item.kind === "transfer";
  const other = item.other_account_id != null ? names.accounts.get(item.other_account_id) : null;
  const unsorted = !isTransfer && item.category_id == null;
  const about = isTransfer
    ? other
      ? `${Number(item.amount) < 0 ? "To" : "From"} ${other}`
      : "Transfer"
    : unsorted
      ? "No category"
      : (names.categories.get(item.category_id!) ?? "Category");
  const at = new Date(item.timestamp);
  const details = [
    showDay ? dayHeading(dayOf(item)) : null,
    about,
    // A bank that only says the day gets no time: noon would be made up.
    isDateOnlyTimestamp(at) ? null : formatTime(at, names.timeFormat),
  ].filter(Boolean);
  return (
    <Fact
      testID={`transaction-${item.id}`}
      size={17}
      leading={<TransactionLogo item={item} size={44} disc={plain.soft} />}
      label={item.title}
      note={details.join(" · ")}
      noteColor={unsorted ? plain.ink : undefined}
      amount={item.amount}
      currency={item.currency}
      cents
      sign
      onPress={() => router.push(`/transaction/${item.id}`)}
    />
  );
}
