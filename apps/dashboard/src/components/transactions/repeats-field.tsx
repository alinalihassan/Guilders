import type { Transaction } from "@guilders/api/types";
import { ArrowRight } from "lucide-react";

import { CadenceSelect } from "@/components/common/cadence-select";
import { InlineField, QUIET } from "@/components/common/inline-fields";
import { useDialog } from "@/hooks/useDialog";
import { formatDay } from "@/lib/date-range";
import { useAddRecurring, useDecideRecurring, useRecurring } from "@/lib/queries/useInsights";

/** Whether a payment comes back, which the user can say before there's a pattern to detect. */
export function RepeatsField({ transaction }: { transaction: Transaction }) {
  const { data: recurring } = useRecurring();
  const { open } = useDialog("recurring");
  const { close } = useDialog("editTransaction");
  const add = useAddRecurring();
  const { mutate: decide } = useDecideRecurring();
  const item = recurring?.find((candidate) =>
    candidate.history.some((payment) => payment.transaction_id === transaction.id),
  );

  if (transaction.merchant_id == null) {
    return (
      <InlineField label="Repeats">
        <span className="text-muted-foreground px-2 text-sm">Add a merchant to keep track</span>
      </InlineField>
    );
  }
  return (
    <>
      <InlineField label="Repeats">
        <CadenceSelect
          className={QUIET}
          value={add.isPending ? add.variables.cadence : item?.cadence}
          disabled={!recurring || add.isPending}
          onChange={(cadence) => add.mutate({ transaction_id: transaction.id, cadence })}
          onNever={() => item && decide({ keys: [item.key], status: "dismissed" })}
        />
      </InlineField>
      {item && (
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring mb-1.5 ml-[6rem] flex cursor-pointer items-center gap-1 justify-self-start rounded text-left text-xs outline-none focus-visible:ring-2"
          onClick={() => {
            close();
            open({ id: item.key });
          }}
        >
          {item.missed_date
            ? `Expected ${formatDay(item.missed_date)}, not seen since`
            : `Next ${formatDay(item.next_date)}`}
          <ArrowRight className="size-3" />
        </button>
      )}
    </>
  );
}
