import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** A bordered section with an optional title row. */
export function Panel({
  title,
  action,
  children,
  className,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("bg-card min-w-0 rounded-xl border p-5", className)}>
      {(title || action) && (
        <div className="mb-4 flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 className="font-semibold tracking-tight">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
