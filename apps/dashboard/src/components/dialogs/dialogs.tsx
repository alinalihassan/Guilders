import { lazyRouteComponent } from "@tanstack/react-router";
import { Suspense, useEffect } from "react";

import { useStore } from "@/lib/store";
import type { DialogState } from "@/lib/store/dialogStore";

import { DropStatement } from "./drop-statement";

/**
 * Each dialog is its own download. Not `React.lazy`: that shows nothing for 300 ms the first time,
 * even when the code is already there.
 */
const DIALOGS = {
  command: lazyRouteComponent(() => import("./command-menu"), "CommandMenu"),
  addAccount: lazyRouteComponent(() => import("./add-account-dialog"), "AddAccountDialog"),
  addHolding: lazyRouteComponent(() => import("./add-holding-dialog"), "AddHoldingDialog"),
  addTransaction: lazyRouteComponent(
    () => import("./add-transaction-dialog"),
    "AddTransactionDialog",
  ),
  editAccount: lazyRouteComponent(() => import("./edit-account-dialog"), "EditAccountDialog"),
  editTransaction: lazyRouteComponent(
    () => import("./edit-transaction-dialog"),
    "EditTransactionDialog",
  ),
  import: lazyRouteComponent(() => import("./import-dialog"), "ImportDialog"),
  confirmation: lazyRouteComponent(() => import("./confirmation-dialog"), "ConfirmationDialog"),
  mfa: lazyRouteComponent(() => import("./mfa-dialog"), "MFADialog"),
  shortcuts: lazyRouteComponent(() => import("./shortcuts-dialog"), "ShortcutsDialog"),
  addRecurring: lazyRouteComponent(() => import("./add-recurring-dialog"), "AddRecurringDialog"),
  recurring: lazyRouteComponent(() => import("./recurring-sheet"), "RecurringSheet"),
  rule: lazyRouteComponent(() => import("./rule-dialog"), "RuleDialog"),
  inputPrompt: lazyRouteComponent(() => import("./input-prompt-dialog"), "InputPromptDialog"),
} satisfies Record<DialogState["type"], unknown>;

/** Downloads them all, so the first time one opens is as quick as any other. */
export function preloadDialogs() {
  for (const dialog of Object.values(DIALOGS)) void dialog.preload?.();
}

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
