import { useNavigate } from "@tanstack/react-router";
import { Landmark } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AccountSelector } from "@/components/common/account-selector";
import { EmptyState } from "@/components/common/empty-state";
import { StatementImport } from "@/components/transactions/statement-import";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useDialog } from "@/hooks/useDialog";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useBulkDeleteTransactions } from "@/lib/queries/useTransactions";
import { toastWithUndo } from "@/lib/undo";

const DELETE_BATCH = 1000;

export function ImportDialog() {
  const { isOpen, data, close } = useDialog("import");
  const { open: openAddAccount } = useDialog("addAccount");
  const { data: accounts, isLoading } = useAccounts();
  const [chosen, setChosen] = useState<number | undefined>();
  const navigate = useNavigate();
  const { mutateAsync: remove } = useBulkDeleteTransactions();

  const undoImport = async (ids: number[], updateBalance: boolean) => {
    for (let i = 0; i < ids.length; i += DELETE_BATCH) {
      await remove({ target: { ids: ids.slice(i, i + DELETE_BATCH) }, updateBalance });
    }
    toast("Import undone");
  };

  // Cash inside an investment account doesn't come with statements of its own.
  const everyday =
    accounts?.filter((account) => account.subtype === "depository" && account.parent == null) ?? [];
  const accountId =
    chosen ?? data?.accountId ?? (everyday.length === 1 ? everyday[0]!.id : undefined);
  const account = accounts?.find((item) => item.id === accountId);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import a statement</DialogTitle>
          <DialogDescription>
            Transactions you already have are skipped, so statements can overlap.
          </DialogDescription>
        </DialogHeader>
        {!isLoading && !accounts?.length ? (
          <EmptyState
            icon={Landmark}
            title="Add an account first"
            description="Imported transactions need an account to go in."
          >
            <Button
              onClick={() => {
                close();
                setTimeout(() => openAddAccount(), 40);
              }}
            >
              Add account
            </Button>
          </EmptyState>
        ) : (
          <StatementImport
            key={data?.file ? `${data.file.name}-${data.file.lastModified}` : "choose"}
            file={data?.file}
            accountId={account?.id}
            currency={account?.currency ?? "EUR"}
            onDone={({ imported, skipped, ids, changedBalance }) => {
              close();
              const description = skipped ? `${skipped} were already there.` : undefined;
              if (imported) {
                toastWithUndo(
                  `${imported.toLocaleString()} ${imported === 1 ? "transaction" : "transactions"} imported`,
                  () => void undoImport(ids, changedBalance),
                  { description },
                );
              } else toast("Nothing new in that statement", { description });
              if (imported) navigate({ to: "/transactions", search: { account: account?.id } });
            }}
          >
            <div className="grid gap-1.5">
              <Label>Account</Label>
              <AccountSelector
                value={accountId}
                onChange={setChosen}
                placeholder="Select account"
              />
            </div>
          </StatementImport>
        )}
      </DialogContent>
    </Dialog>
  );
}
