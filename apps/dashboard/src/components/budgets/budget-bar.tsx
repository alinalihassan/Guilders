import { budgetState } from "@/lib/budgets";
import { cn } from "@/lib/utils";

/**
 * What is spent, and lighter after it the bills still to come. The notch is where you would be when
 * spending evenly.
 */
export function BudgetBar({
  budget,
  spent,
  upcoming,
  gone,
  className,
}: {
  budget: number;
  spent: number;
  upcoming: number;
  /** The part of the month that is over, from 0 to 1. */
  gone: number;
  className?: string;
}) {
  const { status } = budgetState({ budget, spent, upcoming });
  const share = (amount: number) => `${Math.min(1, budget > 0 ? amount / budget : 0) * 100}%`;
  const color = { over: "bg-destructive", short: "bg-attention", fine: "bg-chart-income" }[status];
  return (
    <span className={cn("relative block h-1.5", className)} aria-hidden>
      <span className="bg-muted absolute inset-0 overflow-hidden rounded-full">
        <span
          className={cn(
            "absolute inset-y-0 left-0 rounded-full opacity-35 transition-[width] duration-500 motion-reduce:transition-none",
            color,
          )}
          style={{ width: share(spent + upcoming) }}
        />
        <span
          className={cn(
            "absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 motion-reduce:transition-none",
            color,
          )}
          style={{ width: share(spent) }}
        />
      </span>
      {gone < 1 && (
        <span
          className="bg-foreground/45 absolute -inset-y-0.5 w-0.5 rounded-full"
          style={{ left: `${gone * 100}%` }}
        />
      )}
    </span>
  );
}
