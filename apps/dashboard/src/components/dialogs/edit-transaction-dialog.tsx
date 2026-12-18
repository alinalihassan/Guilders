import type { ListedTransaction, Transaction, TransactionKind } from "@guilders/api/types";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { AccountSelector } from "@/components/common/account-selector";
import { CategorySelector } from "@/components/common/category-selector";
import { FileUploader } from "@/components/common/file-uploader";
import { MerchantLogo } from "@/components/common/merchant-logo";
import { MerchantSelector } from "@/components/common/merchant-selector";
import { Money } from "@/components/common/money";
import { TagSelector } from "@/components/common/tag-selector";
import { useCategorize, useChangeTransactions } from "@/components/transactions/use-categorize";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useDialog } from "@/hooks/useDialog";
import { parseAmount } from "@/lib/csv";
import { formatDay, toDay } from "@/lib/date-range";
import { isDateOnlyTimestamp, useFormattedTime } from "@/lib/format-time";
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

/** Fields look like text until you point at them, and open right where they are. */
const QUIET =
  "h-9 min-h-9 w-full border-transparent bg-transparent px-2 shadow-none hover:bg-muted [&>svg]:opacity-0 hover:[&>svg]:opacity-50 focus-visible:[&>svg]:opacity-50 focus-visible:ring-offset-0";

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
        {transaction && <Details key={transaction.id} initial={transaction} onClose={close} />}
      </SheetContent>
    </Sheet>
  );
}

function Details({ initial, onClose }: { initial: Transaction; onClose: () => void }) {
  const { data: transaction = initial } = useTransaction(initial);
  const { mutate: save, isPending, isSuccess } = useSaveTransaction(transaction);
  const { mutate: remove } = useRemoveTransaction();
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
  const title = merchant?.name ?? listedTitle ?? transaction.description;
  const amount = Number(transaction.amount);
  const timestamp = new Date(transaction.timestamp);
  const day = String(transaction.timestamp).slice(0, 10);
  const time = useFormattedTime(timestamp);
  const target = { ids: [transaction.id] };

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
        <div className="flex items-center gap-3">
          <MerchantLogo
            key={merchant?.logo_url}
            name={title}
            logoUrl={merchant?.logo_url}
            className="size-12 text-lg"
          />
          <div className="min-w-0">
            <SheetTitle className="truncate">{title}</SheetTitle>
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
            <EditableAmount
              value={amount}
              currency={transaction.currency}
              signed={transaction.kind !== "transfer"}
              onSave={(value) => save({ amount: String(value) })}
            />
          )}
        </div>

        <div className="mt-6 grid gap-0.5">
          {transaction.kind !== "transfer" && (
            <Field label="Category">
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
                    { id: transaction.id, merchant },
                    categories?.find((candidate) => candidate.id === id) ??
                      (id == null ? null : { id, name: "the new category" }),
                  )
                }
              />
            </Field>
          )}
          <Field label="Merchant">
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
          </Field>
          <Field label="Counts as">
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
          </Field>
          <Field label="Account">
            {isSynced ? (
              <span className="px-2 text-sm">{account?.name}</span>
            ) : (
              <AccountSelector
                className={QUIET}
                value={transaction.account_id}
                onChange={(account_id) => save({ account_id })}
              />
            )}
          </Field>
          {!isSynced && (
            <Field label="Date">
              <DayField
                day={day}
                onChange={(next) =>
                  save({
                    timestamp: new Date(`${next}${timestamp.toISOString().slice(10)}`),
                  })
                }
              />
            </Field>
          )}
          <Field label="Tags">
            <TagSelector
              className={cn(QUIET, "h-auto py-1")}
              value={transaction.tags.map((tag) => tag.id)}
              placeholder="Add tags"
              onChange={(tag_ids) => save({ tag_ids })}
            />
          </Field>
        </div>

        <div className="mt-5 grid gap-4">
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
              <p className="mt-1 break-words">{transaction.description}</p>
            </div>
          ) : (
            <AutosaveText
              label="Description"
              value={transaction.description}
              onSave={(description) => description && save({ description })}
            />
          )}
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
            <Button variant="outline" className="justify-between" asChild>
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
                onConfirm: () => {
                  remove(transaction);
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

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-9 grid-cols-[5.5rem_minmax(0,1fr)] items-center">
      <span className="text-muted-foreground text-sm">{label}</span>
      {children}
    </div>
  );
}

/** The headline amount. Click it to type another one. */
function EditableAmount({
  value,
  currency,
  signed,
  onSave,
}: {
  value: number;
  currency: string;
  signed: boolean;
  onSave: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);

  if (draft == null) {
    return (
      <button
        type="button"
        aria-label="Change the amount"
        className="hover:bg-muted focus-visible:ring-ring -mx-2 cursor-text rounded-lg px-2 outline-none focus-visible:ring-2"
        onClick={() => {
          cancelled.current = false;
          setDraft(value.toFixed(2));
        }}
      >
        <Money value={value} currency={currency} signed={signed} smallCents />
      </button>
    );
  }
  const parsed = parseAmount(draft);
  return (
    <input
      // Opened by a click on the amount itself.
      autoFocus
      inputMode="decimal"
      aria-label={`Amount in ${currency}`}
      aria-invalid={parsed == null}
      value={draft}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          cancelled.current = true;
          event.currentTarget.blur();
        }
      }}
      onBlur={() => {
        if (!cancelled.current && parsed != null && parsed !== value) onSave(parsed);
        setDraft(null);
      }}
      className="bg-muted aria-invalid:text-destructive -mx-2 w-full rounded-lg px-2 tabular-nums outline-none"
    />
  );
}

function DayField({ day, onChange }: { day: string; onChange: (day: string) => void }) {
  const [open, setOpen] = useState(false);
  const selected = new Date(`${day}T00:00`);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="hover:bg-muted focus-visible:ring-ring h-9 cursor-pointer rounded-md px-2 text-left text-sm outline-none focus-visible:ring-2"
        >
          {formatDay(day, { weekday: true, year: true })}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected}
          autoFocus
          onSelect={(next) => {
            if (next) onChange(toDay(next));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** Text that saves shortly after typing stops, and when the sheet closes. */
function AutosaveText({
  label,
  value,
  onSave,
  multiline = false,
  placeholder,
}: {
  label: string;
  value: string;
  onSave: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState(value);
  const unsaved = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flush = () => {
    clearTimeout(timer.current);
    if (unsaved.current != null) onSave(unsaved.current);
    unsaved.current = null;
  };
  const latestFlush = useRef(flush);
  useEffect(() => {
    latestFlush.current = flush;
  });
  useEffect(() => () => latestFlush.current(), []);

  const props = {
    value: text,
    placeholder,
    onBlur: flush,
    onChange: (event: { target: { value: string } }) => {
      const next = event.target.value;
      setText(next);
      unsaved.current = next.trim();
      clearTimeout(timer.current);
      timer.current = setTimeout(() => latestFlush.current(), 700);
    },
  };
  return (
    <label className="grid gap-1.5">
      <span className="text-muted-foreground text-xs font-medium">{label}</span>
      {multiline ? (
        <Textarea {...props} className="field-sizing-content min-h-16 resize-none" />
      ) : (
        <Input {...props} />
      )}
    </label>
  );
}
