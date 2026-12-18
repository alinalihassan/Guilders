import { useState } from "react";

import { AccountSelector } from "@/components/common/account-selector";
import { CategorySelector } from "@/components/common/category-selector";
import { DayField } from "@/components/common/day-field";
import { MerchantSelector } from "@/components/common/merchant-selector";
import { PayeeInput } from "@/components/common/payee-input";
import { Segmented } from "@/components/common/segmented";
import { TagSelector } from "@/components/common/tag-selector";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, inputTriggerStyles } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useDialog } from "@/hooks/useDialog";
import { parseAmount } from "@/lib/csv";
import { toDay } from "@/lib/date-range";
import { currencyDigits } from "@/lib/money";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useAddTransaction, useTransactionSearch } from "@/lib/queries/useTransactions";
import { cn } from "@/lib/utils";

export function AddTransactionDialog() {
  const { isOpen, close, data } = useDialog("addTransaction");
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add transaction</DialogTitle>
          <DialogDescription className="sr-only">
            Record money that came in or went out
          </DialogDescription>
        </DialogHeader>
        <TransactionForm initialAccountId={data?.accountId} onDone={close} />
      </DialogContent>
    </Dialog>
  );
}

function TransactionForm({
  initialAccountId,
  onDone,
}: {
  initialAccountId?: number;
  onDone: () => void;
}) {
  const { data: accounts = [] } = useAccounts();
  const add = useAddTransaction();
  const [direction, setDirection] = useState<"out" | "in">("out");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [chosenAccountId, setAccountId] = useState(initialAccountId);
  const [day, setDay] = useState(() => toDay(new Date()));
  // Undefined until the user chooses, null when they choose to have none.
  const [chosenCategoryId, setCategoryId] = useState<number | null>();
  const [merchant, setMerchant] = useState<{ id: number; name?: string }>();
  const [tagIds, setTagIds] = useState<number[]>([]);
  const [notes, setNotes] = useState("");
  const [tried, setTried] = useState(false);

  // Most people spend from one account, so start there.
  const accountId =
    chosenAccountId ??
    (accounts.find((item) => item.subtype === "depository") ?? accounts.at(0))?.id;
  const account = accounts.find((item) => item.id === accountId);
  const digits = currencyDigits(account?.currency);
  const value = Math.abs(parseAmount(amount, { digits }) ?? 0);

  // What the last payment to this merchant was filed under is the best guess.
  const { data: earlier, isPlaceholderData } = useTransactionSearch(
    { merchant: merchant?.id, type: direction === "out" ? "spending" : "income" },
    { limit: 1, enabled: merchant !== undefined },
  );
  const usualCategoryId =
    merchant && !isPlaceholderData ? (earlier?.items[0]?.category_id ?? undefined) : undefined;
  const categoryId =
    chosenCategoryId === undefined ? usualCategoryId : (chosenCategoryId ?? undefined);

  const save = () => {
    setTried(true);
    if (!value || !description.trim() || !account || add.isPending) return;
    add.mutate(
      {
        account_id: account.id,
        amount: (direction === "out" ? -value : value).toFixed(digits),
        currency: account.currency,
        description: description.trim(),
        category_id: categoryId,
        merchant_id: merchant?.id,
        notes,
        tag_ids: tagIds,
        timestamp: new Date(`${day}T12:00:00Z`),
      },
      { onSuccess: onDone },
    );
  };

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <Segmented
        label="Direction"
        value={direction}
        onChange={(next) => {
          setDirection(next);
          setCategoryId(undefined);
        }}
        options={[
          { value: "out", label: "Money out" },
          { value: "in", label: "Money in" },
        ]}
      />

      <div className="grid grid-cols-2 gap-4">
        <Field
          id="transaction-amount"
          label={account ? `Amount in ${account.currency}` : "Amount"}
          error={tried && !value ? "Enter an amount, such as 12.50" : undefined}
        >
          <Input
            id="transaction-amount"
            inputMode="decimal"
            autoComplete="off"
            autoFocus
            placeholder="0.00"
            className="tabular-nums"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </Field>
        <Field id="transaction-day" label="Date">
          <DayField
            id="transaction-day"
            day={day}
            onChange={setDay}
            className={cn(inputTriggerStyles, "cursor-pointer")}
          />
        </Field>
      </div>

      <Field
        id="transaction-description"
        label={direction === "out" ? "Paid to" : "From"}
        error={tried && !description.trim() ? "Enter a name" : undefined}
      >
        <PayeeInput
          id="transaction-description"
          value={description}
          onChange={(next) => {
            setDescription(next);
            // Another name is another merchant, unless it was chosen below.
            if (merchant?.name) setMerchant(undefined);
          }}
          onPick={(picked) => {
            setDescription(picked.name);
            setMerchant(picked);
          }}
        />
      </Field>

      <Field label="Category">
        <CategorySelector
          value={categoryId}
          onChange={(id) => setCategoryId(id ?? null)}
          placeholder="Choose a category"
          classification={direction === "out" ? "expense" : "income"}
          allowClear
        />
        {categoryId !== undefined && chosenCategoryId === undefined && (
          <p className="text-muted-foreground text-xs">Same as last time.</p>
        )}
      </Field>

      <Field label="Account" error={tried && !account ? "Choose an account" : undefined}>
        <AccountSelector value={accountId} onChange={setAccountId} placeholder="Choose account" />
      </Field>

      <Collapsible>
        <CollapsibleTrigger className="text-muted-foreground hover:text-foreground cursor-pointer text-sm underline-offset-4 hover:underline data-[state=open]:hidden">
          Add merchant, tags or a note
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-5">
          <Field label="Merchant">
            <MerchantSelector
              value={merchant?.id}
              onChange={(id) => setMerchant(id === undefined ? undefined : { id })}
              placeholder="Choose a merchant"
            />
          </Field>
          <Field label="Tags">
            <TagSelector value={tagIds} onChange={setTagIds} placeholder="Choose tags" />
          </Field>
          <Field id="transaction-notes" label="Note">
            <Textarea
              id="transaction-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
        </CollapsibleContent>
      </Collapsible>

      <DialogFooter>
        <Button type="submit" disabled={add.isPending}>
          {add.isPending ? "Adding" : "Add transaction"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Field({
  id,
  label,
  error,
  children,
}: {
  id?: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
