import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import * as React from "react";
import { type ChevronProps, type DayButtonProps, DayPicker } from "react-day-picker";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const DAY_NAME = new Intl.DateTimeFormat("en-GB", { dateStyle: "full" });
const arrow = cn(buttonVariants({ variant: "ghost" }), "size-8 p-0 aria-disabled:opacity-50");

/** One month to pick a day from, with weeks that start on Monday like the rest of the app. */
function Calendar({ className, classNames, ...props }: React.ComponentProps<typeof DayPicker>) {
  return (
    <DayPicker
      showOutsideDays
      weekStartsOn={1}
      labels={{ labelDayButton: (date) => DAY_NAME.format(date) }}
      className={cn("w-fit p-3", className)}
      classNames={{
        months: "relative",
        month: "grid gap-3",
        nav: "absolute inset-x-0 top-0 flex justify-between",
        button_previous: arrow,
        button_next: arrow,
        month_caption: "flex h-8 items-center justify-center",
        caption_label: "text-sm font-medium select-none",
        weekdays: "flex",
        weekday: "text-muted-foreground w-9 text-xs font-normal select-none",
        week: "mt-1 flex",
        day: "size-9 p-0 text-center",
        ...classNames,
      }}
      // Kept outside, or every render would make new ones and lose the focus.
      components={COMPONENTS}
      {...props}
    />
  );
}

function Chevron({ className, orientation }: ChevronProps) {
  const Icon = orientation === "left" ? ChevronLeftIcon : ChevronRightIcon;
  return <Icon className={cn("size-4", className)} />;
}

function Day({ day: _day, modifiers, className, ...props }: DayButtonProps) {
  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);

  return (
    <button
      ref={ref}
      type="button"
      className={cn(
        "hover:bg-muted focus-visible:ring-ring size-9 cursor-pointer rounded-full text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-40",
        modifiers.outside && "text-muted-foreground",
        modifiers.today && "text-primary font-semibold",
        modifiers.selected && "bg-primary text-primary-foreground hover:bg-primary",
        className,
      )}
      {...props}
    />
  );
}

const COMPONENTS = { Chevron, DayButton: Day };

export { Calendar };
