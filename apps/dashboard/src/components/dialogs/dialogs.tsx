import { type ComponentType, lazy, type LazyExoticComponent, Suspense, useEffect } from "react";

import { useStore } from "@/lib/store";
import type { DialogState } from "@/lib/store/dialogStore";

import { DropStatement } from "./drop-statement";

/** Each dialog is downloaded the first time it opens. */
const DIALOGS: Record<DialogState["type"], LazyExoticComponent<ComponentType>> = {
  command: lazy(() => import("./command-menu").then((m) => ({ default: m.CommandMenu }))),
  addAccount: lazy(() =>
    import("./add-account-dialog").then((m) => ({ default: m.AddAccountDialog })),
  ),
  addHolding: lazy(() =>
    import("./add-holding-dialog").then((m) => ({ default: m.AddHoldingDialog })),
  ),
  addTransaction: lazy(() =>
    import("./add-transaction-dialog").then((m) => ({ default: m.AddTransactionDialog })),
  ),
  editAccount: lazy(() =>
    import("./edit-account-dialog").then((m) => ({ default: m.EditAccountDialog })),
  ),
  editTransaction: lazy(() =>
    import("./edit-transaction-dialog").then((m) => ({ default: m.EditTransactionDialog })),
  ),
  import: lazy(() => import("./import-dialog").then((m) => ({ default: m.ImportDialog }))),
  confirmation: lazy(() =>
    import("./confirmation-dialog").then((m) => ({ default: m.ConfirmationDialog })),
  ),
  mfa: lazy(() => import("./mfa-dialog").then((m) => ({ default: m.MFADialog }))),
  shortcuts: lazy(() => import("./shortcuts-dialog").then((m) => ({ default: m.ShortcutsDialog }))),
  addRecurring: lazy(() =>
    import("./add-recurring-dialog").then((m) => ({ default: m.AddRecurringDialog })),
  ),
  recurring: lazy(() => import("./recurring-sheet").then((m) => ({ default: m.RecurringSheet }))),
  rule: lazy(() => import("./rule-dialog").then((m) => ({ default: m.RuleDialog }))),
  inputPrompt: lazy(() =>
    import("./input-prompt-dialog").then((m) => ({ default: m.InputPromptDialog })),
  ),
};

export function Dialogs() {
  const dialogs = useStore((state) => state.dialogs);
  const openDialog = useStore((state) => state.openDialog);
  const closeDialog = useStore((state) => state.closeDialog);
  const commandOpen = dialogs.some((dialog) => dialog.type === "command" && dialog.isOpen);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      if (commandOpen) closeDialog("command");
      else openDialog({ type: "command", pages: [] });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [commandOpen, openDialog, closeDialog]);

  const busy = dialogs.some((dialog) => dialog.isOpen);
  const list = dialogs.map(({ type }) => {
    const Dialog = DIALOGS[type];
    return (
      <Suspense key={type} fallback={null}>
        <Dialog />
      </Suspense>
    );
  });
  return (
    <>
      {!busy && <DropStatement />}
      {list}
    </>
  );
}
