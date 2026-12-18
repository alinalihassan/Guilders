import type { Account } from "@guilders/api/types";
import { useNavigate } from "@tanstack/react-router";

import { useDialog } from "@/hooks/useDialog";
import { useRemoveAccount } from "@/lib/queries/useAccounts";

/** Asks first, then leaves the page of the account that is gone. */
export function useDeleteAccount() {
  const navigate = useNavigate();
  const { open: confirm } = useDialog("confirmation");
  const { mutate: remove } = useRemoveAccount();

  return (account: Account, onDeleted?: () => void) =>
    confirm({
      title: `Delete ${account.name}?`,
      description:
        account.parent == null
          ? "Its transactions and history are deleted too. You can't get them back."
          : "It's taken out of the account it is in. You can't get it back.",
      confirmText: "Delete",
      variant: "destructive",
      onConfirm: () =>
        remove(account.id, {
          onSuccess: () => {
            onDeleted?.();
            void navigate(
              account.parent == null
                ? { to: "/accounts" }
                : { to: "/accounts/$id", params: { id: String(account.parent) } },
            );
          },
        }),
    });
}
