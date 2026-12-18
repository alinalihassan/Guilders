import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  addMonths,
  type DateRange,
  monthOf,
  monthSoFar,
  presetRange,
  RANGE_PRESETS,
  rangeLabel,
  today,
} from "@/lib/date-range";
import { cn } from "@/lib/utils";

export function DateRangePicker({
  value,
  onChange,
  allowAll = false,
}: {
  value: Partial<DateRange>;
  onChange: (range: Partial<DateRange>) => void;
  allowAll?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const label = rangeLabel(value);
  const month = monthOf(value);
  const step = (count: -1 | 1) => {
    const isBack = count === -1;
    const Icon = isBack ? ChevronLeft : ChevronRight;
    return (
      <Button
        variant="ghost"
        size="sm"
        className="text-muted-foreground w-8 px-0"
        aria-label={isBack ? "The month before" : "The month after"}
        disabled={!isBack && month! >= today().slice(0, 7)}
        onClick={() => onChange(monthSoFar(addMonths(month!, count)))}
      >
        <Icon />
      </Button>
    );
  };
  const choose = (range: Partial<DateRange>) => {
    onChange(range);
    setOpen(false);
  };
  const options = [
    ...(allowAll ? [{ label: "All time", range: {} as Partial<DateRange> }] : []),
    ...RANGE_PRESETS.map((preset) => ({ label: preset.label, range: presetRange(preset.value) })),
  ];

  const picker = (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn(allowAll && (value.from || value.to) && "border-primary")}
        >
          <CalendarDays className="text-muted-foreground" />
          {label}
          <ChevronDown className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 p-1.5">
        {options.map((option) => (
          <button
            key={option.label}
            type="button"
            onClick={() => choose(option.range)}
            className={cn(
              "hover:bg-accent focus-visible:bg-accent flex h-9 w-full cursor-pointer items-center rounded-md px-2.5 text-sm outline-none",
              option.label === label && "bg-accent font-medium",
            )}
          >
            {option.label}
          </button>
        ))}
        <form
          key={`${value.from}-${value.to}`}
          className="mt-1.5 grid gap-2 border-t px-1 pt-3 pb-1"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const from = String(data.get("from") ?? "");
            const to = String(data.get("to") ?? "");
            if (!from || !to) return;
            choose(from <= to ? { from, to } : { from: to, to: from });
          }}
        >
          <label className="text-muted-foreground grid grid-cols-[2.5rem_1fr] items-center text-xs">
            From
            <Input type="date" name="from" defaultValue={value.from} required className="h-9" />
          </label>
          <label className="text-muted-foreground grid grid-cols-[2.5rem_1fr] items-center text-xs">
            To
            <Input type="date" name="to" defaultValue={value.to} required className="h-9" />
          </label>
          <Button type="submit" size="sm" variant="secondary">
            Use these dates
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
  if (!month) return picker;
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {step(-1)}
      {picker}
      {step(1)}
    </div>
  );
}
