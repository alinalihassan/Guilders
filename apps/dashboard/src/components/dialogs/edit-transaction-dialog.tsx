import type { ListedTransaction, Transaction, TransactionKind } from "@guilders/api/types";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import { type KeyboardEvent, useRef } from "react";

import { AccountSelector } from "@/components/common/account-selector";
import { CategorySelector } from "@/components/common/category-selector";
import { DayField } from "@/components/common/day-field";
import { FileUploader } from "@/components/common/file-uploader";
import { AutosaveText, InlineField, InlineNumber, QUIET } from "@/components/common/inline-fields";
import { MerchantSelector } from "@/components/common/merchant-selector";
import { Money } from "@/components/common/money";
import { TagSelector } from "@/components/common/tag-selector";
import { PaymentRules } from "@/components/transactions/payment-rules";
import { RepeatsField } from "@/components/transactions/repeats-field";
import { TransactionLogo } from "@/components/transactions/transaction-logo";
import { useCategorize, useChangeTransactions } from "@/components/transactions/use-categorize";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useDialog } from "@/hooks/useDialog";
import { formatDay } from "@/lib/date-range";
import { isDateOnlyTimestamp, useFormattedTime } from "@/lib/format-time";
import { currencyDigits } from "@/lib/money";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import { useFiles } from "@/lib/queries/useFiles";
import { useMerchants } from "@/lib/queries/useMerchants";
import {
  useRemoveTransaction,
  useSaveTransaction,
  useTransaction,
} from "@/lib/queries/useTransactions";
import { cn } from "@/lib/utils";

const KINDS: Record<TransactionKind, { label: string; means: string }> = {
  standard: { label: "Income or spending", means: "marked as ordinary" },
  refund: { label: "Money back for a purchase", means: "marked as money back" },
  transfer: { label: "Transfer between my accounts", means: "marked as a transfer" },
};

export function EditTransactionDialog() {
  const { isOpen, data, close, update } = useDialog("editTransaction");
  const content = useRef<HTMLDivElement>(null);
  const transaction = data?.transaction;
  const siblings = data?.siblings ?? [];
  const index = siblings.findIndex((item) => item.id === transaction?.id);
  const previous = siblings[index - 1];
  const next = index < 0 ? undefined : siblings[index + 1];
  const show = (item: Transaction) => update({ transaction: item, siblings });

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    // Menus opened from here report their keys too.
    if (event.defaultPrevented || !content.current?.contains(target)) return;
    if (target.closest("input, textarea, [role=combobox]") || event.metaKey || event.ctrlKey)
      return;
    const to =
      event.key === "ArrowDown" || event.key === "j"
        ? next
        : event.key === "ArrowUp" || event.key === "k"
          ? previous
          : undefined;
    if (to) show(to);
    else if (event.key === "c")
      content.current.querySelector<HTMLElement>("[data-category]")?.click();
    else if (event.key === "r")
      content.current.querySelector<HTMLElement>("[data-make-rule]")?.click();
    else return;
    event.preventDefault();
  };

  return (
    <Sheet open={isOpen && !!transaction} onOpenChange={(open) => !open && close()}>
      <SheetContent
        ref={content}
        className="flex w-full flex-col gap-0 p-0 sm:max-w-md"
        onKeyDown={onKeyDown}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          content.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          // Back to the row that was looked at last, which may not be the one clicked.
          const row = document.querySelector<HTMLElement>(
            `[data-transaction="${transaction?.id}"] [data-row]`,
          );
          if (!row) return;
          event.preventDefault();
          row.focus({ preventScroll: true });
        }}
      >
        <div className="flex h-14 shrink-0 items-center gap-1 px-4">
          {siblings.length > 1 && index >= 0 && (
            <>
              <Button
                size="icon"
                variant="ghost"
                className="size-8"
                aria-label="Previous transaction"
                disabled={!previous}
                onClick={() => previous && show(previous)}
              >
                <ChevronUp />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="size-8"
                aria-label="Next transaction"
                disabled={!next}
                onClick={() => next && show(next)}
              >
                <ChevronDown />
              </Button>
            </>
          )}
        </div>
        {transaction && (
          <Details key={transaction.id} initial={transaction} onShow={show} onClose={close} />
        )}
      </SheetContent>
    </Sheet>
  );
}

function Details({
  initial,
  onShow,
  onClose,
}: {
  initial: Transaction;
  onShow: (transaction: Transaction) => void;
  onClose: () => void;
}) {
  const { data: transaction = initial } = useTransaction(initial);
  const { mutate: save, isPending, isSuccess } = useSaveTransaction(transaction);
  const { mutateAsync: remove } = useRemoveTransaction();
  const { open: confirm } = useDialog("confirmation");
  const { change } = useChangeTransactions();
  const categorize = useCategorize();
  const { data: merchants } = useMerchants();
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const files = useFiles({ entityType: "transaction", entityId: transaction.id });

  // The bank decides these for a connected account.
  const isSynced = !!transaction.provider_transaction_id;
  const merchant = merchants?.find((candidate) => candidate.id === transaction.merchant_id);
  const account = accounts?.find((candidate) => candidate.id === transaction.account_id);
  const listedTitle = "title" in initial ? (initial as ListedTransaction).title : undefined;
  const amount = Number(transaction.amount);
  const otherAccountId =
    transaction.kind === "transfer"
      ? (transaction.other_side?.account_id ??
        ("other_account_id" in initial ? (initial as ListedTransaction).other_account_id : null))
      : null;
  const otherAccount = accounts?.find((candidate) => candidate.id === otherAccountId)?.name;
  // The same name as in the list it was opened from.
  const title = otherAccount
    ? `${amount < 0 ? "To" : "From"} ${otherAccount}`
    : (merchant?.name ?? listedTitle ?? transaction.description);
  const timestamp = new Date(transaction.timestamp);
  const day = String(transaction.timestamp).slice(0, 10);
  const time = useFormattedTime(timestamp);
  const target = { ids: [transaction.id] };

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
        <div className="flex items-center gap-3">
          <TransactionLogo
            item={{ ...transaction, title, logoUrl: merchant?.logo_url }}
            className="size-12 text-lg"
          />
          <div className="min-w-0">
            <SheetTitle className="line-clamp-2 wrap-anywhere">{title}</SheetTitle>
            <SheetDescription>
              {formatDay(day, { weekday: true })}
              {!isDateOnlyTimestamp(timestamp) && `, ${time}`}
            </SheetDescription>
          </div>
        </div>

        <div className="mt-5 text-3xl font-semibold tracking-tight">
          {isSynced ? (
            <Money
              value={amount}
              currency={transaction.currency}
              signed={transaction.kind !== "transfer"}
              smallCents
            />
          ) : (
            <InlineNumber
              value={amount}
              label={`the amount in ${transaction.currency}`}
              decimals={currencyDigits(transaction.currency)}
              onSave={(value) => save({ amount: String(value) })}
              className="-mx-2"
            >
              <Money
                value={amount}
                currency={transaction.currency}
                signed={transaction.kind !== "transfer"}
                smallCents
              />
            </InlineNumber>
          )}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-0.5">
          {transaction.kind !== "transfer" && (
            <InlineField label="Category">
              <CategorySelector
                className={QUIET}
                value={transaction.category_id ?? undefined}
                placeholder="Add a category"
                allowClear
                classification={
                  amount > 0 && transaction.kind === "standard" ? "income" : "expense"
                }
                onChange={(id) =>
                  categorize(
                    { ...transaction, merchant },
                    categories?.find((candidate) => candidate.id === id) ??
                      (id == null ? null : { id, name: "the new category" }),
                  )
                }
              />
            </InlineField>
          )}
          {transaction.kind !== "transfer" && (
            <CategoryReason transaction={transaction} merchantName={merchant?.name} />
          )}
          <InlineField label="Merchant">
            <MerchantSelector
              className={QUIET}
              value={transaction.merchant_id ?? undefined}
              placeholder="Add a merchant"
              onChange={(id) =>
                change({ ids: [transaction.id] }, { merchant_id: id ?? null }, () =>
                  id == null ? "Merchant removed" : "Merchant changed",
                )
              }
            />
          </InlineField>
          <InlineField label="Counts as">
            <Select
              value={transaction.kind}
              onValueChange={(kind: TransactionKind) =>
                change(target, { kind }, () => `Now ${KINDS[kind].means}`)
              }
            >
              <SelectTrigger className={QUIET} aria-label="Counts as">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(KINDS).map(([kind, { label }]) => (
                  <SelectItem key={kind} value={kind}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </InlineField>
          {transaction.kind === "standard" && <RepeatsField transaction={transaction} />}
          {transaction.kind === "transfer" && transaction.other_side && (
            <InlineField label={amount < 0 ? "To" : "From"}>
              <button
                type="button"
                className="hover:bg-muted focus-visible:ring-ring group flex h-9 min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-left text-sm outline-none focus-visible:ring-2"
                onClick={() => onShow(transaction.other_side!)}
              >
                <span className="truncate">
                  {accounts?.find((item) => item.id === transaction.other_side!.account_id)?.name ??
                    "Another account"}
                </span>
                <ArrowRight className="text-muted-foreground size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
              </button>
            </InlineField>
          )}
          <InlineField label="Account">
            {isSynced ? (
              <span className="px-2 text-sm">{account?.name}</span>
            ) : (
              <AccountSelector
                className={QUIET}
                value={transaction.account_id}
                currency={transaction.currency}
                onChange={(account_id) => save({ account_id })}
              />
            )}
          </InlineField>
          {!isSynced && (
            <InlineField label="Date">
              <DayField
                className="hover:bg-muted focus-visible:ring-ring h-9 cursor-pointer rounded-md px-2 text-left text-sm outline-none focus-visible:ring-2"
                day={day}
                onChange={(next) =>
                  save({
                    timestamp: new Date(`${next}${timestamp.toISOString().slice(10)}`),
                  })
                }
              />
            </InlineField>
          )}
          <InlineField label="Tags">
            <TagSelector
              className={cn(QUIET, "h-auto py-1")}
              value={transaction.tags.map((tag) => tag.id)}
              placeholder="Add tags"
              onChange={(tag_ids) => save({ tag_ids })}
            />
          </InlineField>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4">
          <AutosaveText
            label="Note"
            multiline
            placeholder="Add a note"
            value={transaction.notes ?? ""}
            onSave={(notes) => save({ notes })}
          />
          {isSynced ? (
            <div className="text-sm">
              <p className="text-muted-foreground text-xs font-medium">From your bank</p>
              <p className="mt-1 wrap-anywhere">{transaction.description}</p>
            </div>
          ) : (
            <AutosaveText
              label="Description"
              value={transaction.description}
              onSave={(description) => description && save({ description })}
            />
          )}
          <PaymentRules transaction={transaction} />
          <div>
            <p className="text-muted-foreground mb-1.5 text-xs font-medium">Receipts and files</p>
            <FileUploader
              maxFileCount={10}
              accept={{ "application/pdf": [], "image/*": [] }}
              onUpload={files.uploadFile}
              disabled={files.isUploading}
              documents={files.documents}
              isLoadingDocuments={files.isLoadingDocuments}
              onRemoveExisting={async (id) => {
                await files.deleteFile(id);
              }}
              getFileUrl={files.getFileUrl}
            />
          </div>
          {merchant && (
            <Button variant="outline" className="min-w-0 justify-between" asChild>
              <Link to="/transactions" search={{ merchant: merchant.id }} onClick={onClose}>
                <span className="truncate">Everything at {merchant.name}</span>
                <ArrowRight />
              </Link>
            </Button>
          )}
        </div>
      </div>

      <div className="text-muted-foreground flex h-14 shrink-0 items-center justify-between border-t px-6 text-xs">
        <span aria-live="polite">
          {isPending ? "Saving…" : isSuccess ? "Saved" : "Changes save as you go"}
        </span>
        {!isSynced && (
          <Button
            variant="ghost"
            size="sm"
            className="hover:text-destructive -mr-2"
            onClick={() =>
              confirm({
                title: "Delete this transaction?",
                description: `It's taken out of ${account?.name ?? "the account"}'s balance too. This can't be undone.`,
                confirmText: "Delete",
                variant: "destructive",
                onConfirm: async () => {
                  await remove(transaction);
                  onClose();
                },
              })
            }
          >
            <Trash2 />
            Delete
          </Button>
        )}
      </div>
    </>
  );
}

/** Says who decided the category. */
function CategoryReason({
  transaction,
  merchantName,
}: {
  transaction: Transaction;
  merchantName: string | undefined;
}) {
  const hasCategory = transaction.category_id != null;
  const reason =
    transaction.category_source === "rule" && hasCategory
      ? "One of your rules chose this."
      : transaction.reviewed_at && hasCategory
        ? transaction.category_source === "exception"
          ? "You chose this, for this payment only."
          : "You chose this."
        : transaction.category_source === "history" && hasCategory
          ? `Where you put ${merchantName ?? "this shop"} before.`
          : transaction.category_source === "ai"
            ? hasCategory
              ? "A guess from the name. Pick another if it’s wrong."
              : "Nothing could tell where this belongs."
            : hasCategory
              ? "From the list of known shops."
              : "A rule can file payments like this for you.";

  return (
    <p className="text-muted-foreground mb-1.5 pl-[calc(5.5rem+0.5rem)] text-xs text-pretty">
      {reason}
    </p>
  );
}
