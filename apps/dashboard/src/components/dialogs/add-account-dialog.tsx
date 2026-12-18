import { Link } from "@tanstack/react-router";
import { toast } from "sonner";

import { AccountFields, useNewAccount } from "@/components/accounts/account-fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useDialog } from "@/hooks/useDialog";
import { useAddAccount } from "@/lib/queries/useAccounts";
import { useUser } from "@/lib/queries/useUser";

export function AddAccountDialog() {
  const { isOpen, close } = useDialog("addAccount");
  const { open: openImport } = useDialog("import");
  const { data: user } = useUser();
  const { mutate: addAccount, isPending } = useAddAccount();
  const form = useNewAccount(user?.currency ?? "EUR", user?.country);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const account = form.submit();
    if (!account) return;
    addAccount(account, {
      onSuccess: (created) => {
        close();
        if (created.subtype !== "depository" && created.subtype !== "creditcard") return;
        toast.success(`${created.name} added`, {
          id: "account-added",
          action: {
            label: "Import a statement",
            onClick: () => openImport({ accountId: created.id }),
          },
        });
      },
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add account</DialogTitle>
          <DialogDescription>
            You keep its balance up to date yourself, or by importing statements. Rather have it
            done for you?{" "}
            <Link
              to="/settings/connections"
              onClick={close}
              className="text-primary font-medium underline-offset-4 hover:underline"
            >
              Connect a bank or broker
            </Link>
            .
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} noValidate className="grid gap-6">
          <AccountFields form={form} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Adding…" : "Add account"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
