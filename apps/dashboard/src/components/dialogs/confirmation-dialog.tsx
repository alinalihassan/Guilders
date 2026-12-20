import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useConfirming } from "@/hooks/useConfirming";
import { useDialog } from "@/hooks/useDialog";

export function ConfirmationDialog() {
  const { isOpen, data, close } = useDialog("confirmation");
  const { isPending, confirm } = useConfirming(() => data?.onConfirm(), close);

  if (!isOpen || !data) return null;

  const {
    title = "Are you sure?",
    description = "This action cannot be undone.",
    confirmText = "Confirm",
    cancelText = "Cancel",
    variant = "destructive",
  } = data;

  return (
    <Dialog open={isOpen} onOpenChange={() => !isPending && close()}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" disabled={isPending} onClick={close}>
            {cancelText}
          </Button>
          <Button variant={variant} pending={isPending} onClick={confirm}>
            {confirmText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
