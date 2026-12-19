import { keyLabel } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";

/** The keys for something, at the end of its menu row. */
export function Shortcut({ keys, className }: { keys: string[]; className?: string }) {
  return (
    <span className={cn("ml-auto flex gap-1 pl-4 max-md:hidden", className)} aria-hidden>
      {keys.map((key) => (
        <Kbd key={key}>{keyLabel(key)}</Kbd>
      ))}
    </span>
  );
}

/** A key on the keyboard. */
export function Kbd({ className, ...props }: React.HTMLAttributes<HTMLElement>) {
  return (
    <kbd
      className={cn(
        "bg-muted text-muted-foreground inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border px-1 font-sans text-[11px] font-medium",
        className,
      )}
      {...props}
    />
  );
}
