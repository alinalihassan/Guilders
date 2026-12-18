import { Checkbox as CheckboxPrimitive } from "radix-ui";
import * as React from "react";

import { cn } from "@/lib/utils";

/** The tick draws itself in. The clickable area is larger than the box. */
const Checkbox = React.forwardRef<
  React.ElementRef<typeof CheckboxPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>
>(({ className, ...props }, ref) => (
  <CheckboxPrimitive.Root
    ref={ref}
    className={cn(
      "peer group/check relative size-[18px] shrink-0 cursor-pointer rounded-[6px] border-[1.5px] border-muted-foreground/35 bg-background text-primary-foreground outline-none transition-[background-color,border-color,transform] duration-150 after:absolute after:-inset-2 hover:border-primary/70 active:scale-90 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary",
      className,
    )}
    {...props}
  >
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="absolute inset-0 m-auto size-3.5"
    >
      <path
        d="M3.5 8.5 6.5 11.5 12.5 4.75"
        pathLength={1}
        className="opacity-0 transition-[stroke-dashoffset,opacity] duration-200 ease-out [stroke-dasharray:1] [stroke-dashoffset:1] group-data-[state=checked]/check:opacity-100 group-data-[state=checked]/check:[stroke-dashoffset:0]"
      />
      <path
        d="M4 8h8"
        className="origin-center scale-x-0 transition-transform duration-150 group-data-[state=indeterminate]/check:scale-x-100"
      />
    </svg>
  </CheckboxPrimitive.Root>
));
Checkbox.displayName = CheckboxPrimitive.Root.displayName;

export { Checkbox };
