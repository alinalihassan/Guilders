import type { Category, RulePreview } from "@guilders/api/types";
import { ArrowRight, Loader2, Plus, TriangleAlert, X } from "lucide-react";
import { type ReactNode, useState } from "react";

import { AccountSelector } from "@/components/common/account-selector";
import { CategoryBadge } from "@/components/common/category-badge";
import { CategorySelector } from "@/components/common/category-selector";
import { Money } from "@/components/common/money";
import { Segmented } from "@/components/common/segmented";
import { TagSelector } from "@/components/common/tag-selector";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useDebounced } from "@/hooks/useDebounced";
import { useDialog } from "@/hooks/useDialog";
import { formatDay } from "@/lib/date-range";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import { useRulePreview, useSaveRule } from "@/lib/queries/useRules";
import {
  draftFromRule,
  EMPTY_DRAFT,
  hasAmounts,
  missingFromDraft,
  payloadFromDraft,
  type RuleDraft,
} from "@/lib/rules";
import { cn } from "@/lib/utils";

export function RuleDialog() {
  const { isOpen, data, close } = useDialog("rule");
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        {/* Made again for every rule, so nothing of the last one is left in it. */}
        {data && <RuleForm key={data.rule?.id ?? "new"} {...data} onClose={close} />}
      </DialogContent>
    </Dialog>
  );
}

function RuleForm({
  rule,
  draft: start,
  from,
  onClose,
}: NonNullable<ReturnType<typeof useDialog<"rule">>["data"]> & { onClose: () => void }) {
  const [draft, setDraft] = useState<RuleDraft>(
    () => start ?? (rule ? draftFromRule(rule) : EMPTY_DRAFT),
  );
  const [tried, setTried] = useState(false);
  const { mutate: save, isPending } = useSaveRule();
  const { data: categories } = useCategories();
  const { data: accounts } = useAccounts();

  const set = (change: Partial<RuleDraft>) => setDraft((current) => ({ ...current, ...change }));
  const payload = payloadFromDraft(draft);
  const missing = missingFromDraft(draft);
  const category = categories?.find((item) => item.id === draft.categoryId);
  const looksFor =
    payload.payee_enabled || payload.amount_enabled || payload.account_ids.length > 0;
  // As text, so that it only counts as changed when something in it did.
  const written = JSON.stringify(payload);
  const settled = useDebounced(written);
  const preview = useRulePreview(
    { ...(JSON.parse(settled) as typeof payload), id: rule?.id, transaction_id: from?.id },
    looksFor && hasAmounts(draft),
  );

  const submit = () => {
    setTried(true);
    if (missing) return;
    save({ id: rule?.id, rule: payload }, { onSuccess: onClose });
  };

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogHeader className="px-6 pt-6 pb-4">
        <DialogTitle>
          {rule ? "Change rule" : from ? "New rule from this payment" : "New rule"}
        </DialogTitle>
        <DialogDescription>
          A rule comes before anything Guilders works out by itself, for payments you have and ones
          still to come. What you sorted yourself stays yours, and deleting the rule puts everything
          back.
        </DialogDescription>
      </DialogHeader>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 pb-6">
        <Part title="When a payment">
          <Row label="Name or text">
            <div className="grid gap-2">
              <div className="flex gap-2">
                <Select
                  value={draft.match}
                  onValueChange={(match: RuleDraft["match"]) => set({ match })}
                >
                  <SelectTrigger className="w-32 shrink-0" aria-label="How the text should match">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="contains">contains</SelectItem>
                    <SelectItem value="exact">is exactly</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  autoFocus={!draft.text}
                  aria-label="Name or text to look for"
                  value={draft.text}
                  onChange={(event) => set({ text: event.target.value })}
                  placeholder="Albert Heijn, rent, …"
                />
              </div>
              {from && from.choices.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-muted-foreground text-xs">From this payment:</span>
                  {from.choices.map((choice) => {
                    const isChosen = draft.text.trim().toLowerCase() === choice.toLowerCase();
                    return (
                      <button
                        key={choice}
                        type="button"
                        aria-pressed={isChosen}
                        className={cn(
                          "focus-visible:ring-ring h-7 max-w-full cursor-pointer truncate rounded-md border px-2 text-xs font-medium outline-none focus-visible:ring-2",
                          isChosen
                            ? "bg-foreground text-background border-transparent"
                            : "hover:bg-muted",
                        )}
                        onClick={() => set({ text: choice })}
                      >
                        {choice}
                      </button>
                    );
                  })}
                </div>
              )}
              <p className="text-muted-foreground text-xs">
                Looks at the merchant and at what the bank wrote. Capitals and accents don’t matter.
              </p>
            </div>
          </Row>

          {draft.hasAmount && (
            <Row label="Amount" onRemove={() => set({ hasAmount: false })}>
              <div className="grid gap-2">
                <Segmented
                  label="Which way the money goes"
                  value={draft.direction}
                  onChange={(direction) => set({ direction })}
                  options={[
                    { value: "any", label: "Either way" },
                    { value: "spending", label: "Money out" },
                    { value: "income", label: "Money in" },
                  ]}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={draft.compare}
                    onValueChange={(compare: RuleDraft["compare"]) => set({ compare })}
                  >
                    <SelectTrigger className="w-32 shrink-0" aria-label="How much">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">of any size</SelectItem>
                      <SelectItem value="eq">of exactly</SelectItem>
                      <SelectItem value="gt">over</SelectItem>
                      <SelectItem value="lt">under</SelectItem>
                      <SelectItem value="between">between</SelectItem>
                    </SelectContent>
                  </Select>
                  {draft.compare !== "none" && (
                    <AmountInput
                      label={draft.compare === "between" ? "Lowest amount" : "Amount"}
                      value={draft.amount}
                      onChange={(amount) => set({ amount })}
                    />
                  )}
                  {draft.compare === "between" && (
                    <>
                      <span className="text-muted-foreground text-sm">and</span>
                      <AmountInput
                        label="Highest amount"
                        value={draft.amountMax}
                        onChange={(amountMax) => set({ amountMax })}
                      />
                    </>
                  )}
                </div>
              </div>
            </Row>
          )}

          {draft.hasAccounts && (
            <Row label="Account" onRemove={() => set({ hasAccounts: false })}>
              <div className="grid gap-2">
                {draft.accountIds.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5">
                    {draft.accountIds.map((id) => (
                      <li
                        key={id}
                        className="bg-muted flex h-7 items-center gap-1 rounded-md pr-1 pl-2 text-xs font-medium"
                      >
                        {accounts?.find((item) => item.id === id)?.name ?? "Account"}
                        <button
                          type="button"
                          aria-label="Leave this account out"
                          className="text-muted-foreground hover:text-foreground cursor-pointer rounded p-0.5"
                          onClick={() =>
                            set({ accountIds: draft.accountIds.filter((item) => item !== id) })
                          }
                        >
                          <X className="size-3" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <AccountSelector
                  placeholder={
                    draft.accountIds.length ? "Add another account" : "Choose an account"
                  }
                  onChange={(id) =>
                    set({ accountIds: [...draft.accountIds.filter((item) => item !== id), id] })
                  }
                />
              </div>
            </Row>
          )}

          <div className="flex flex-wrap gap-2">
            {!draft.hasAmount && (
              <More
                onClick={() =>
                  set({
                    hasAmount: true,
                    direction: draft.direction === "any" ? "spending" : draft.direction,
                  })
                }
              >
                Amount
              </More>
            )}
            {!draft.hasAccounts && <More onClick={() => set({ hasAccounts: true })}>Account</More>}
          </div>
        </Part>

        <Part title="Then">
          <Row label="File under">
            <div className="grid gap-2">
              <CategorySelector
                value={draft.categoryId}
                onChange={(categoryId) => set({ categoryId })}
                placeholder="Leave the category alone"
                allowClear
              />
              {category?.name === "Transfers" && (
                <p className="text-muted-foreground text-xs">
                  Under Transfers it counts as money between your own accounts: not spending and not
                  income.
                </p>
              )}
            </div>
          </Row>
          {draft.hasRename && (
            <Row label="Call it" onRemove={() => set({ hasRename: false })}>
              <Input
                aria-label="New merchant name"
                value={draft.rename}
                onChange={(event) => set({ rename: event.target.value })}
                placeholder="The name you want to see"
              />
            </Row>
          )}
          {draft.hasTags && (
            <Row label="Tag with" onRemove={() => set({ hasTags: false })}>
              <TagSelector value={draft.tagIds} onChange={(tagIds) => set({ tagIds })} />
            </Row>
          )}
          <div className="flex flex-wrap gap-2">
            {!draft.hasRename && <More onClick={() => set({ hasRename: true })}>New name</More>}
            {!draft.hasTags && <More onClick={() => set({ hasTags: true })}>Tags</More>}
          </div>
        </Part>

        <Part title="What it does">
          {looksFor ? (
            <Outcome
              preview={preview.data}
              isWaiting={preview.isFetching || settled !== written}
              isError={preview.isError}
              toCategory={category}
              rename={payload.rename_merchant}
              hasAction={
                payload.set_category_id != null ||
                !!payload.rename_merchant ||
                payload.tag_ids.length > 0
              }
            />
          ) : (
            <p className="text-muted-foreground text-sm">
              Fill in what to look for, and the payments it finds show up here.
            </p>
          )}
        </Part>
      </div>

      <div className="flex flex-col-reverse gap-2 border-t px-6 py-4 sm:flex-row sm:items-center sm:justify-end">
        {tried && missing && (
          <p role="alert" className="text-destructive text-sm sm:mr-auto">
            {missing}
          </p>
        )}
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending && <Loader2 className="animate-spin" />}
          {rule ? "Save rule" : "Add rule"}
        </Button>
      </div>
    </form>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{title}</h3>
      {children}
    </section>
  );
}

function Row({
  label,
  onRemove,
  children,
}: {
  label: string;
  onRemove?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_1.75rem] gap-x-3 gap-y-1.5 sm:grid-cols-[6.5rem_minmax(0,1fr)_1.75rem]">
      <span
        className={cn(
          "self-center text-sm font-medium sm:self-start sm:pt-2.5",
          !onRemove && "col-span-2 sm:col-span-1",
        )}
      >
        {label}
      </span>
      {onRemove && (
        <button
          type="button"
          aria-label={`Leave out: ${label}`}
          className="text-muted-foreground hover:bg-muted hover:text-foreground flex size-7 cursor-pointer items-center justify-center rounded-md sm:order-last sm:mt-1.5"
          onClick={onRemove}
        >
          <X className="size-4" />
        </button>
      )}
      <div className={cn("col-span-2 min-w-0", onRemove && "sm:col-span-1")}>{children}</div>
    </div>
  );
}

function More({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-8 border-dashed"
      onClick={onClick}
    >
      <Plus />
      {children}
    </Button>
  );
}

function AmountInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      aria-label={label}
      inputMode="decimal"
      className="w-28 tabular-nums"
      placeholder="0.00"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

const SHOWN = 5;
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const STATE_NOTE: Record<Exclude<RulePreview["samples"][number]["state"], "change">, string> = {
  same: "Already like this",
  yours: "You sorted this",
  earlier: "An earlier rule files this",
};

function Outcome({
  preview,
  isWaiting,
  isError,
  toCategory,
  rename,
  hasAction,
}: {
  preview: RulePreview | undefined;
  isWaiting: boolean;
  isError: boolean;
  toCategory: Category | undefined;
  rename: string | null;
  /** Until the rule does something, there is nothing to compare the payments with. */
  hasAction: boolean;
}) {
  const { data: categories } = useCategories();
  if (!preview) {
    return (
      <p className="text-muted-foreground text-sm">
        {isError ? "Couldn’t look up which payments this finds." : "Looking…"}
      </p>
    );
  }
  const found = preview.count === 1 ? "1 payment" : `${preview.count} payments`;
  const notes = hasAction
    ? [
        preview.same && preview.same !== preview.count && `${preview.same} already like this`,
        preview.yours &&
          `${preview.yours} you sorted yourself, left as ${preview.yours === 1 ? "it is" : "they are"}`,
        preview.earlier && `${preview.earlier} filed by an earlier rule`,
      ].filter(Boolean)
    : [];
  const summary = !hasAction
    ? `Finds ${found}.`
    : preview.changes === preview.count
      ? `Finds ${found} and changes ${preview.count === 1 ? "it" : "them all"}.`
      : preview.same === preview.count
        ? `Finds ${found}, all as the rule wants ${preview.count === 1 ? "it" : "them"}.`
        : preview.changes === 0
          ? `Finds ${found} and changes none.`
          : `Finds ${found}, changes ${preview.changes}.`;
  const samples = preview.samples.slice(0, SHOWN);

  return (
    <div
      className={cn("space-y-3 transition-opacity", isWaiting && "opacity-60")}
      aria-live="polite"
    >
      {preview.payment === "missed" && (
        <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          This no longer fits the payment you started from.
        </p>
      )}
      <p className="text-sm">
        {preview.count === 0 ? (
          "No payment so far. It will still catch new ones that fit."
        ) : (
          <>
            <span className="font-medium">{summary}</span>
            <span className="text-muted-foreground">
              {!hasAction && " Choose what should happen to them."}
              {notes.length > 0 && ` ${capitalise(notes.join(", "))}.`}
            </span>
          </>
        )}
      </p>
      {samples.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {samples.map((sample) => {
            const from = categories?.find((item) => item.id === sample.category_id);
            const name = sample.merchant_name ?? sample.description;
            const isChange = hasAction && sample.state === "change";
            return (
              <li key={sample.id} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {isChange && rename ? rename : name}
                  </p>
                  <p className="text-muted-foreground truncate text-xs">
                    {formatDay(sample.date.slice(0, 10))}
                    {isChange && rename && rename !== name && ` · was ${name}`}
                  </p>
                </div>
                <div className="flex min-w-0 shrink-0 flex-col items-end gap-1">
                  <Money
                    value={sample.amount}
                    currency={sample.currency}
                    signed
                    className="text-sm tabular-nums"
                  />
                  {!hasAction ? null : sample.state !== "change" ? (
                    <span className="text-muted-foreground text-xs">
                      {STATE_NOTE[sample.state]}
                    </span>
                  ) : toCategory && sample.category_id !== toCategory.id ? (
                    <span className="flex items-center gap-1.5 text-xs">
                      {from ? (
                        <CategoryBadge category={from} />
                      ) : (
                        <span className="text-muted-foreground">No category</span>
                      )}
                      <ArrowRight className="text-muted-foreground size-3 shrink-0" />
                      <CategoryBadge category={toCategory} />
                    </span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {preview.count > samples.length && (
        <p className="text-muted-foreground text-xs">And {preview.count - samples.length} more.</p>
      )}
    </div>
  );
}
