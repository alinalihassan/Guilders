import { DEFAULT_CATEGORY_COLOR } from "@guilders/api/types";
import { createElement } from "react";

import { categoryIcon } from "@/lib/category-icons";
import { cn } from "@/lib/utils";

type CategoryLike = { color?: string | null; icon?: string | null };

type CategoryColorIconProps = {
  /** Category object (e.g. from API or form state with value/icon). */
  category?: CategoryLike;
  /** Override color when not using category. */
  color?: string | null;
  /** Override icon when not using category. */
  icon?: string | null;
  size?: "sm" | "default" | "lg";
  className?: string;
};

const sizeClasses = {
  sm: "size-5 p-1",
  default: "size-6 p-1.5",
  lg: "size-8 p-2",
} as const;

export function CategoryColorIcon({
  category,
  color: colorProp,
  icon,
  size = "default",
  className,
}: CategoryColorIconProps) {
  const color = (colorProp ?? category?.color)?.trim() || DEFAULT_CATEGORY_COLOR;

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full",
        sizeClasses[size],
        className,
      )}
      style={{ backgroundColor: `color-mix(in oklab, ${color} 14%, transparent)` }}
      aria-hidden
    >
      {createElement(categoryIcon(icon ?? category?.icon), {
        className: "size-full shrink-0",
        // Pulled towards the text colour so pale and dark picks both stay visible.
        style: { color: `color-mix(in oklab, ${color} 82%, hsl(var(--foreground)))` },
        strokeWidth: 2,
      })}
    </span>
  );
}
