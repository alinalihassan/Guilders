import { toast } from "@/lib/toast";

let pending: { run: () => void; toastId: string | number } | null = null;

/** Says what happened and offers to take it back, from the message or with ⌘Z. */
export function toastWithUndo(
  message: string,
  undo: () => void,
  options: { description?: string; action?: { label: string; onClick: () => void } } = {},
) {
  // Only as long as the message is there. A later ⌘Z must not take back something from long ago.
  const forget = () => {
    if (pending?.toastId === toastId) pending = null;
  };
  const run = () => {
    forget();
    toast.dismiss(toastId);
    undo();
  };
  const button = { label: "Undo", onClick: run };
  const toastId = toast(message, {
    description: options.description,
    duration: 10_000,
    onAutoClose: forget,
    onDismiss: forget,
    action: options.action
      ? {
          label: options.action.label,
          onClick: () => {
            forget();
            options.action?.onClick();
          },
        }
      : button,
    cancel: options.action ? button : undefined,
  });
  pending = { run, toastId };
}

/** Takes back the last change, if there is one. */
export function undoLast(): boolean {
  if (!pending) return false;
  pending.run();
  return true;
}
