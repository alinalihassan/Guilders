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

export function ImportDialog() {
  const { isOpen, data, close } = useDialog("import");
  const { open: openAddAccount } = useDialog("addAccount");
  const { data: accounts, isLoading } = useAccounts();
  const [chosen, setChosen] = useState<number | undefined>();
  const navigate = useNavigate();

  const everyday = accounts?.filter((account) => account.subtype === "depository") ?? [];
  const accountId =
    chosen ?? data?.accountId ?? (everyday.length === 1 ? everyday[0]!.id : undefined);
  const account = accounts?.find((item) => item.id === accountId);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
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
            accountId={account?.id}
            currency={account?.currency ?? "EUR"}
            onDone={({ imported, skipped }) => {
              close();
              toast.success(
                imported ? `${imported} transactions imported` : "Nothing new in that statement",
                {
                  description: skipped ? `${skipped} were already there.` : undefined,
                },
              );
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
