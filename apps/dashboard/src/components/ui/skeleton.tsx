import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("animate-pulse rounded-md bg-muted", className)} {...props} />;
}

/** A line that is still on its way. Text of about the same length keeps its place, also once it wraps. */
function TextSkeleton({ children }: { children: string }) {
  return (
    <span
      aria-hidden
      className="bg-muted animate-pulse rounded box-decoration-clone text-transparent select-none"
    >
      {children}
    </span>
  );
}

export { Skeleton, TextSkeleton };
