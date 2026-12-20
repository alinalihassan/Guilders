import type { CreateAccount } from "@guilders/api/types";
import { useState } from "react";

import { HoldingFields, useNewHolding } from "@/components/accounts/holding-fields";
import { Segmented } from "@/components/common/segmented";
import { Button } from "@/components/ui/button";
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
import { useDialog } from "@/hooks/useDialog";
import { parseAmount } from "@/lib/csv";
import { currencyDigits } from "@/lib/money";
import { useAccount, useAddAccount } from "@/lib/queries/useAccounts";

export function AddHoldingDialog() {
  const { isOpen, data, close } = useDialog("addHolding");
  const { data: account } = useAccount(data?.accountId ?? 0);
  const replacesValue = !account?.children?.length && Number(account?.value ?? 0) !== 0;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add to {account?.name ?? "this account"}</DialogTitle>
          <DialogDescription>
            {replacesValue
              ? "From now on this account is worth what you add to it, instead of the amount you filled in."
              : "Prices are updated every hour."}
          </DialogDescription>
        </DialogHeader>
        {account && (
          <HoldingForm accountId={account.id} currency={account.currency} onClose={close} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function HoldingForm({
  accountId,
  currency,
  onClose,
}: {
  accountId: number;
  currency: string;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<"investment" | "cash">("investment");
  const [cash, setCash] = useState("");
  const [cashError, setCashError] = useState(false);
  const [round, setRound] = useState(0);
  const holding = useNewHolding(currency);
  const { mutate: add, isPending } = useAddAccount();
  const [addsAnother, setAddsAnother] = useState(false);

  const build = (): CreateAccount | null => {
    if (kind === "investment") return holding.submit(accountId);
    const amount = parseAmount(cash, { digits: currencyDigits(currency) });
    setCashError(amount == null);
    if (amount == null) return null;
    return {
      type: "asset" as CreateAccount["type"],
      subtype: "depository" as CreateAccount["subtype"],
      name: "Cash",
      value: String(amount),
      currency,
      parent: accountId,
    };
  };
  const save = (another: boolean) => {
    const account = build();
    if (!account) return;
    setAddsAnother(another);
    add(account, {
      onSuccess: () => {
        if (!another) return onClose();
        holding.reset();
        setRound(round + 1);
      },
    });
  };

  return (
    <form
      className="grid gap-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save(false);
      }}
    >
      <Segmented
        label="What to add"
        value={kind}
        onChange={setKind}
        options={[
          { value: "investment", label: "Stock, fund or coin" },
          { value: "cash", label: "Cash" },
        ]}
      />
      {kind === "investment" ? (
        <HoldingFields key={round} form={holding} autoFocus />
      ) : (
        <div className="grid gap-2">
          <Label htmlFor="holding-cash">Cash in the account, in {currency}</Label>
          <Input
            id="holding-cash"
            autoFocus
            value={cash}
            onChange={(event) => setCash(event.target.value)}
            placeholder="0.00"
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={cashError}
          />
          {cashError && (
            <p className="text-destructive text-sm">Enter a number, such as 1250.50.</p>
          )}
        </div>
      )}
      <DialogFooter>
        {kind === "investment" && (
          <Button
            type="button"
            variant="ghost"
            disabled={isPending}
            pending={isPending && addsAnother}
            onClick={() => save(true)}
          >
            Add and continue
          </Button>
        )}
        <Button type="submit" disabled={isPending} pending={isPending && !addsAnother}>
          {isPending && !addsAnother ? "Adding…" : "Add"}
        </Button>
      </DialogFooter>
    </form>
  );
}
