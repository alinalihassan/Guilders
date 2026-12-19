import { ChevronsUpDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { inputTriggerStyles } from "@/components/ui/input";
import { useCategories } from "@/lib/queries/useCategories";
import { cn } from "@/lib/utils";

import { CategoryColorIcon } from "./category-color-icon";
import { CategoryPicker } from "./category-picker";

type CategorySelectorProps = {
  value?: number;
  onChange: (value: number | undefined) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  /** Only show categories of this kind. */
  classification?: "income" | "expense";
  /** Show an option that clears the selection. */
  allowClear?: boolean;
};

/** The category picker as a form field. */
export function CategorySelector({
  value,
  onChange,
  disabled,
  placeholder = "Select category",
  className,
  classification,
  allowClear,
}: CategorySelectorProps) {
  const { data: categories } = useCategories();
  const selected = categories?.find((category) => category.id === value);

  return (
    <CategoryPicker
      value={value}
      onSelect={(category) => onChange(category?.id)}
      classification={classification}
      allowClear={allowClear}
      matchTriggerWidth
    >
      <Button
        type="button"
        variant="outline"
        role="combobox"
        aria-label={`Category: ${selected?.name ?? placeholder}`}
        data-category
        disabled={disabled}
        className={cn(
          inputTriggerStyles,
          "font-normal hover:bg-card hover:text-foreground",
          className,
        )}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2 text-left">
          {selected && <CategoryColorIcon category={selected} />}
          <span className={cn("truncate", !selected && "text-muted-foreground")}>
            {selected?.name ?? placeholder}
          </span>
        </span>
        <ChevronsUpDown className="opacity-50" />
      </Button>
    </CategoryPicker>
  );
}
