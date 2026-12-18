import { CategoryColorIcon } from "./category-color-icon";

type CategoryLike = { name?: string; color?: string | null; icon?: string | null };

export function CategoryBadge({ category }: { category?: CategoryLike }) {
  if (!category) return null;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-sm">
      <CategoryColorIcon category={category} size="sm" />
      <span className="truncate">{category.name}</span>
    </span>
  );
}
