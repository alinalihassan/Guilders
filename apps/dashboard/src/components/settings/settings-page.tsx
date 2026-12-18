import type { ReactNode } from "react";

/** The heading of one settings page, with its main action on the right. */
export function SettingsPage({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-6 pb-10">
      <div className="flex items-start justify-between gap-4 sm:gap-6 md:pt-1.5">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
          {description && (
            <p className="text-muted-foreground mt-1 text-sm text-pretty">{description}</p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </div>
  );
}
