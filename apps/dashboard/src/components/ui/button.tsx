import { type VariantProps, cva } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import { Slot as SlotPrimitive } from "radix-ui";
import * as React from "react";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline: "border border-input bg-background hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
        lg: "h-11 rounded-md px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Waiting for what it started: turns it off, and puts a spinner where its icon is. */
  pending?: boolean;
}

/** A little longer than it takes a dialog to fade out. */
const CLOSING_MS = 300;

/** Keeps looking busy while the dialog it is in closes, so the button doesn't come back for a moment. */
function useStaysPending(pending: boolean, children: React.ReactNode) {
  const ref = React.useRef<HTMLButtonElement>(null);
  const busyWith = React.useRef<React.ReactNode>(null);
  const wasPending = React.useRef(pending);
  const [closing, setClosing] = React.useState<{ children: React.ReactNode } | null>(null);

  React.useLayoutEffect(() => {
    const isDone = wasPending.current && !pending;
    wasPending.current = pending;
    if (pending) busyWith.current = children;
    else if (isDone && ref.current?.closest("[role$=dialog][data-state=closed]")) {
      setClosing({ children: busyWith.current });
    }
  }, [pending, children]);

  React.useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => setClosing(null), CLOSING_MS);
    return () => clearTimeout(timer);
  }, [closing]);

  return { ref, isPending: pending || !!closing, content: closing ? closing.children : children };
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, asChild = false, pending = false, disabled, children, ...props },
    forwarded,
  ) => {
    const { ref, isPending, content } = useStaysPending(pending, children);
    React.useImperativeHandle(forwarded, () => ref.current!);
    const classes = cn(
      buttonVariants({ variant, size }),
      isPending && "[&>svg~svg]:hidden",
      className,
    );
    if (asChild) {
      return (
        <SlotPrimitive.Slot className={classes} ref={ref} {...props}>
          {children}
        </SlotPrimitive.Slot>
      );
    }
    return (
      <button
        className={classes}
        ref={ref}
        {...props}
        disabled={disabled || isPending}
        aria-busy={isPending || undefined}
      >
        {isPending && <LoaderCircle className="animate-spin" aria-hidden />}
        {content}
      </button>
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
