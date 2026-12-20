import type { Category } from "@guilders/api/types";
import { Check, CircleSlash, Plus } from "lucide-react";
import { type ReactNode, useState } from "react";

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAddCategory, useCategories } from "@/lib/queries/useCategories";
import { cn } from "@/lib/utils";
import { flattenCategoryTree } from "@/lib/utils/category-tree";

import { CategoryColorIcon } from "./category-color-icon";

type CategoryPickerProps = {
  children: ReactNode;
  value?: number | null;
  onSelect: (category: Category | null) => void;
  classification?: "income" | "expense";
  allowClear?: boolean;
  /** For filters: a first row that clears the choice. Choosing the current one again does too. */
  allLabel?: string;
  matchTriggerWidth?: boolean;
  align?: "start" | "end";
  side?: "top" | "bottom";
};

/** A searchable list of categories behind any trigger. Typing a new name offers to create it. */
export function CategoryPicker({
  children,
  onSelect,
  matchTriggerWidth = false,
  align = "start",
  side,
  ...options
}: CategoryPickerProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align={align}
        side={side}
        className={cn("p-0", matchTriggerWidth ? "w-(--radix-popover-trigger-width)" : "w-64")}
      >
        <CategoryOptions
          {...options}
          onSelect={(category) => {
            onSelect(category);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** Only there while the picker is open, since every row of a long list has a picker. */
function CategoryOptions({
  value,
  onSelect,
  classification,
  allowClear = false,
  allLabel,
}: Pick<CategoryPickerProps, "value" | "onSelect" | "classification" | "allowClear" | "allLabel">) {
  const { categoryTree } = useCategories();
  const { mutate: addCategory, isPending } = useAddCategory();
  const [search, setSearch] = useState("");

  const all = flattenCategoryTree(categoryTree, { withDepth: true });
  const options = classification
    ? all.filter((category) => category.classification === classification)
    : all;
  const name = search.trim();
  const canCreate =
    name.length > 0 && !all.some((item) => item.name.toLowerCase() === name.toLowerCase());

  return (
    <Command>
      <CommandInput value={search} onValueChange={setSearch} placeholder="Find a category" />
      <CommandList>
        <CommandEmpty className="text-muted-foreground p-4 text-center text-sm">
          {canCreate ? null : "No categories yet. Type a name to add one."}
        </CommandEmpty>
        <CommandGroup>
          {allLabel && (
            <CommandItem value={allLabel} onSelect={() => onSelect(null)}>
              {allLabel}
              {value == null && <Check className="ml-auto size-4" />}
            </CommandItem>
          )}
          {options.map((category) => (
            <CommandItem
              key={category.id}
              value={`${category.name} ${category.id}`}
              onSelect={() => onSelect(allLabel && category.id === value ? null : category)}
            >
              <span
                className="flex min-w-0 items-center gap-2"
                style={{ marginLeft: (category.depth ?? 0) * 12 }}
              >
                <CategoryColorIcon category={category} />
                <span className="truncate">{category.name}</span>
              </span>
              {category.id === value && <Check className="ml-auto size-4" />}
            </CommandItem>
          ))}
        </CommandGroup>
        {(canCreate || allowClear) && <CommandSeparator />}
        {(canCreate || allowClear) && (
          <CommandGroup forceMount>
            {canCreate && (
              <CommandItem
                forceMount
                value={`create-${name}`}
                disabled={isPending}
                onSelect={() =>
                  addCategory(
                    { name, classification: classification ?? "expense" },
                    { onSuccess: onSelect },
                  )
                }
              >
                <Plus className="text-muted-foreground mr-2 size-4" />
                Add “{name}”
              </CommandItem>
            )}
            {allowClear && (
              <CommandItem value="No category" onSelect={() => onSelect(null)}>
                <CircleSlash className="text-muted-foreground mr-2 size-4" />
                No category
              </CommandItem>
            )}
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );
}
