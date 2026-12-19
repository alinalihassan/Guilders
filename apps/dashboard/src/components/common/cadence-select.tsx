import type { Recurring } from "@guilders/api/types";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CADENCE_LABEL } from "@/lib/recurring";

type Cadence = Recurring["cadence"];
const NEVER = "never";

/** How often something repeats. With `onNever` it may also not repeat at all. */
export function CadenceSelect({
  value,
  onChange,
  onNever,
  disabled,
  className,
}: {
  value: Cadence | undefined;
  onChange: (cadence: Cadence) => void;
  onNever?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Select
      value={value ?? NEVER}
      disabled={disabled}
      onValueChange={(next) => (next === NEVER ? onNever?.() : onChange(next as Cadence))}
    >
      <SelectTrigger className={className} aria-label="How often it repeats">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {onNever && <SelectItem value={NEVER}>Doesn't repeat</SelectItem>}
        {Object.entries(CADENCE_LABEL).map(([cadence, label]) => (
          <SelectItem key={cadence} value={cadence}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
