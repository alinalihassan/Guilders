import type { Transaction } from "@guilders/api/types";
import { ChevronRight, Workflow } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { useDialog } from "@/hooks/useDialog";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import { useMerchants } from "@/lib/queries/useMerchants";
import { useRules, useRulesAtWork } from "@/lib/queries/useRules";
import { useTags } from "@/lib/queries/useTags";
import { conditionParts, draftFromTransaction, textChoices } from "@/lib/rules";

const amount = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The rules that fit one payment, and a way to make a rule out of it. */
export function PaymentRules({ transaction }: { transaction: Transaction }) {
  const { data: rules } = useRules();
  const { data: merchants } = useMerchants();
  const { data: categories } = useCategories();
  const { data: accounts } = useAccounts();
  const { data: tags } = useTags();
  const { open } = useDialog("rule");
  const { data: atWork } = useRulesAtWork(
    transaction.id,
    // What the rules look at, and whether they still have a say.
    [
      transaction.amount,
      transaction.description,
      transaction.account_id,
      transaction.merchant_id,
      transaction.merchant_by_rule,
      !!transaction.reviewed_at,
    ].join("|"),
    !!rules?.some((rule) => rule.enabled),
  );

  // Rules look at the name a payment has by itself, not at one a rule gave it.
  const ownMerchant = merchants?.find(
    (item) =>
      item.id ===
      (transaction.merchant_by_rule ? transaction.merchant_before_rule : transaction.merchant_id),
  );
  const fitting = (rules?.length ? (atWork?.rules ?? []) : []).flatMap((found) => {
    const rule = rules?.find((item) => item.id === found.id);
    return rule ? [{ ...found, rule }] : [];
  });

  const make = () => {
    const payment = { ...transaction, merchantName: ownMerchant?.name };
    open({
      draft: draftFromTransaction({
        ...payment,
        accountId: transaction.account_id,
        categoryId:
          transaction.kind === "transfer"
            ? categories?.find((item) => item.name === "Transfers")?.id
            : transaction.category_id,
        // Tags a rule put there already have their rule.
        tagIds: fitting.length ? [] : transaction.tags.map((tag) => tag.id),
      }),
      from: { id: transaction.id, choices: textChoices(payment) },
    });
  };

  return (
    <div className="grid gap-1.5">
      {fitting.length > 0 && (
        <>
          <p className="text-muted-foreground text-xs font-medium">
            {fitting.length === 1 ? "Rule that fits this payment" : "Rules that fit this payment"}
          </p>
          <ul className="mb-1 divide-y overflow-hidden rounded-lg border">
            {fitting.map(({ rule, files, names }) => {
              const when = conditionParts(rule, {
                money: (value) => amount.format(value),
                accountName: (id) => accounts?.find((item) => item.id === id)?.name,
              });
              const tagNames = rule.tag_ids
                .map((id) => tags?.find((item) => item.id === id)?.name)
                .filter(Boolean);
              const does = !atWork?.applies
                ? ["Leaves this one alone, because you sorted it yourself"]
                : [
                    files &&
                      `files it under ${categories?.find((item) => item.id === rule.set_category_id)?.name ?? "its category"}`,
                    rule.set_category_id != null && !files && "an earlier rule files it",
                    names && `calls it ${rule.rename_merchant}`,
                    tagNames.length > 0 && `tags it ${tagNames.join(", ")}`,
                  ].filter(Boolean);
              return (
                <li key={rule.id}>
                  <button
                    type="button"
                    className="hover:bg-muted focus-visible:bg-muted flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left outline-none"
                    onClick={() => open({ rule })}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {capitalise(when.join(", ")) || "Every payment"}
                      </span>
                      <span className="text-muted-foreground block text-xs text-pretty">
                        {capitalise(does.join(" · ")) || "Does nothing here"}
                      </span>
                    </span>
                    <ChevronRight className="text-muted-foreground size-4 shrink-0" />
                    <span className="sr-only">Change this rule</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <Button variant="outline" className="min-w-0 justify-between" data-make-rule onClick={make}>
        <span className="flex min-w-0 items-center gap-2">
          <Workflow className="text-muted-foreground" />
          <span className="truncate">
            {fitting.length
              ? "Make another rule from this payment"
              : "Make a rule from this payment"}
          </span>
        </span>
        <Kbd className="max-md:hidden">R</Kbd>
      </Button>
    </div>
  );
}
