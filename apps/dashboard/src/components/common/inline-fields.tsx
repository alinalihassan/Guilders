import { type ReactNode, useEffect, useRef, useState } from "react";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { parseAmount, parseQuantity } from "@/lib/csv";
import { cn } from "@/lib/utils";

/** For pickers that look like text until you point at them, and open right where they are. */
export const QUIET =
  "h-9 min-h-9 w-full border-transparent bg-transparent px-2 shadow-none hover:bg-muted [&>svg]:opacity-0 hover:[&>svg]:opacity-50 focus-visible:[&>svg]:opacity-50 focus-visible:ring-offset-0";

export function InlineField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-9 grid-cols-[5.5rem_minmax(0,1fr)] items-center">
      <span className="text-muted-foreground text-sm">{label}</span>
      {children}
    </div>
  );
}

/** A number shown as text. Click it to type another one; Enter saves and Escape leaves it alone. */
export function InlineNumber({
  value,
  label,
  onSave,
  onClear,
  children,
  decimals = 2,
  positive = false,
  className,
}: {
  value: number | null;
  label: string;
  onSave: (value: number) => void;
  /** Lets the number be emptied. */
  onClear?: () => void;
  /** How it looks when it isn't being changed. */
  children: ReactNode;
  decimals?: number;
  positive?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const shape = "rounded-md px-2 tabular-nums outline-none";

  if (draft == null) {
    return (
      <button
        type="button"
        className={cn(
          shape,
          "hover:bg-muted focus-visible:ring-ring cursor-text text-left focus-visible:ring-2",
          className,
        )}
        onClick={() => {
          cancelled.current = false;
          setDraft(value == null ? "" : decimals <= 3 ? value.toFixed(decimals) : String(value));
        }}
      >
        <span className="sr-only">Change {label}: </span>
        {children}
      </button>
    );
  }
  const parsed = decimals <= 3 ? parseAmount(draft, { digits: decimals }) : parseQuantity(draft);
  const isCleared = onClear != null && draft.trim() === "";
  const valid = isCleared || (parsed != null && (!positive || parsed > 0));
  return (
    <input
      // Opened by a click on the number itself.
      autoFocus
      data-keeps-escape
      inputMode="decimal"
      aria-label={label}
      aria-invalid={!valid}
      value={draft}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          cancelled.current = true;
          event.currentTarget.blur();
        }
      }}
      onBlur={() => {
        if (!cancelled.current && valid && parsed !== value) {
          if (parsed != null) onSave(parsed);
          else onClear?.();
        }
        setDraft(null);
      }}
      className={cn(shape, "bg-muted aria-invalid:text-destructive w-full", className)}
    />
  );
}

/** Text that saves shortly after typing stops, and when the field goes away. */
export function AutosaveText({
  label,
  value,
  onSave,
  multiline = false,
  placeholder,
}: {
  label: string;
  value: string;
  onSave: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState(value);
  const unsaved = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flush = () => {
    clearTimeout(timer.current);
    if (unsaved.current != null) onSave(unsaved.current);
    unsaved.current = null;
  };
  const latestFlush = useRef(flush);
  useEffect(() => {
    latestFlush.current = flush;
  });
  useEffect(() => () => latestFlush.current(), []);

  const props = {
    value: text,
    placeholder,
    onBlur: flush,
    onChange: (event: { target: { value: string } }) => {
      const next = event.target.value;
      setText(next);
      unsaved.current = next.trim();
      clearTimeout(timer.current);
      timer.current = setTimeout(() => latestFlush.current(), 700);
    },
  };
  return (
    <label className="grid gap-1.5">
      <span className="text-muted-foreground text-xs font-medium">{label}</span>
      {multiline ? (
        <Textarea {...props} className="field-sizing-content min-h-16 resize-none" />
      ) : (
        <Input {...props} />
      )}
    </label>
  );
}
