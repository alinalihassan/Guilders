import type { ReactNode } from "react";

/** The frame around signing in, signing up and resetting a password. */
export function AuthCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="w-full max-w-sm px-5 py-16">
      <img src="/assets/logo/logo_filled_rounded.svg" alt="" width={44} height={44} />
      <h1 className="mt-6 text-2xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="text-muted-foreground mt-1.5 text-pretty">{description}</p>}
      <div className="mt-8">{children}</div>
    </div>
  );
}
