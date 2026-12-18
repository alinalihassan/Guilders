import { useState } from "react";

import { AccountSelector } from "@/components/common/account-selector";
import { CategorySelector } from "@/components/common/category-selector";
import { MerchantSelector } from "@/components/common/merchant-selector";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useDialog } from "@/hooks/useDialog";
import { parseAmount } from "@/lib/csv";
import { toDay } from "@/lib/date-range";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useAddTransaction } from "@/lib/queries/useTransactions";

export function AddTransactionDialog() {
  const { isOpen, close, data } = useDialog("addTransaction");
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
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
  const [categoryId, setCategoryId] = useState<number>();
  const [merchantId, setMerchantId] = useState<number>();
  const [tagIds, setTagIds] = useState<number[]>([]);
  const [notes, setNotes] = useState("");
  const [tried, setTried] = useState(false);

  // Most people spend from one account, so start there.
  const accountId =
    chosenAccountId ??
    (accounts.find((item) => item.subtype === "depository") ?? accounts.at(0))?.id;
  const account = accounts.find((item) => item.id === accountId);
  const value = Math.abs(parseAmount(amount) ?? 0);

  const save = () => {
    setTried(true);
    if (!value || !description.trim() || !account || !day || add.isPending) return;
    add.mutate(
      {
        account_id: account.id,
        amount: (direction === "out" ? -value : value).toFixed(2),
        currency: account.currency,
        description: description.trim(),
        category_id: categoryId,
        merchant_id: merchantId,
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
        <Field
          id="transaction-day"
          label="Date"
          error={tried && !day ? "Choose a date" : undefined}
        >
          <Input
            id="transaction-day"
            type="date"
            value={day}
            onChange={(event) => setDay(event.target.value)}
          />
        </Field>
      </div>

      <Field
        id="transaction-description"
        label={direction === "out" ? "Paid to" : "From"}
        error={tried && !description.trim() ? "Enter a name" : undefined}
      >
        <Input
          id="transaction-description"
          autoComplete="off"
          maxLength={1000}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>

      <Field label="Category">
        <CategorySelector
          value={categoryId}
          onChange={setCategoryId}
          placeholder="Choose a category"
          classification={direction === "out" ? "expense" : "income"}
          allowClear
        />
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
              value={merchantId}
              onChange={setMerchantId}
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
