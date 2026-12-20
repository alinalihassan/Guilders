import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";

type Props = ComponentProps<typeof Button> & {
  pendingText?: string;
};

/** Pending while its form is being sent, or for longer with `pending`. */
export function SubmitButton({ children, pendingText, pending: isWaiting, ...props }: Props) {
  const isSending = useFormStatus().pending;
  const pending = isSending || isWaiting;

  return (
    <Button type="submit" pending={pending} {...props}>
      {pending ? pendingText || children : children}
    </Button>
  );
}
