import { useState } from "react";

import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDay, fromDay, toDay } from "@/lib/date-range";

/** A day as text that opens a calendar. Looks the way the caller's classes say. */
export function DayField({
  id,
  day,
  onChange,
  className,
}: {
  id?: string;
  day: string;
  onChange: (day: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = fromDay(day);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button id={id} type="button" className={className}>
          {formatDay(day, { weekday: true, year: true })}
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="Choose a date"
        className="w-auto p-0"
        align="start"
        onOpenAutoFocus={(event) => {
          // Start on the chosen day, so the arrow keys move from there.
          event.preventDefault();
          (event.currentTarget as HTMLElement)
            .querySelector<HTMLElement>("[aria-selected=true] button")
            ?.focus();
        }}
      >
        <Calendar
          mode="single"
          required
          selected={selected}
          defaultMonth={selected}
          onSelect={(next) => {
            onChange(toDay(next));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
