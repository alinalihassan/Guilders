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
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 md:pt-1.5">
        {/* On a phone the button sits next to the title, and the text gets the whole width. */}
        <h2 className="min-w-0 flex-1 text-lg font-semibold tracking-tight">{title}</h2>
        {action && <div className="shrink-0">{action}</div>}
        {description && (
          // The width limit is on the text inside. On this row it would let it move up beside the title.
          <div className="text-muted-foreground -mt-2 basis-full text-sm text-pretty">
            <p className="sm:max-w-[52ch]">{description}</p>
          </div>
        )}
      </div>
      {children}
    </div>
  );
}
