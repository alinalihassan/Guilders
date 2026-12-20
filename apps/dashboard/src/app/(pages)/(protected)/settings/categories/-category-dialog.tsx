import type { Category } from "@guilders/api/types";
import { DEFAULT_CATEGORY_COLOR } from "@guilders/api/types";
import { createElement, useState } from "react";

import { CategoryColorIcon } from "@/components/common/category-color-icon";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { Segmented } from "@/components/common/segmented";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { categoryIcon } from "@/lib/category-icons";
import {
  useAddCategory,
  useCategories,
  useRemoveCategory,
  useUpdateCategory,
} from "@/lib/queries/useCategories";
import { cn } from "@/lib/utils";
import { getCategoryAndDescendantIds } from "@/lib/utils/category-tree";

import { DEFAULT_CATEGORY_ICON, ICON_OPTIONS, PRESET_COLORS } from "./-constants";

type Classification = "income" | "expense";
const TOP_LEVEL = "none";

/** Add or change one category. Remount it (with `key`) for each category. */
export function CategoryDialog({
  category,
  classification,
  onClose,
}: {
  category: Category | null;
  classification: Classification;
  onClose: () => void;
}) {
  const { data: categories = [], categoryTree } = useCategories();
  const add = useAddCategory();
  const update = useUpdateCategory();
  const remove = useRemoveCategory();

  const [name, setName] = useState(category?.name ?? "");
  const [color, setColor] = useState(category?.color ?? DEFAULT_CATEGORY_COLOR);
  const [icon, setIcon] = useState(category?.icon ?? DEFAULT_CATEGORY_ICON);
  const [kind, setKind] = useState<Classification>(
    (category?.classification as Classification | undefined) ?? classification,
  );
  const [parentId, setParentId] = useState(category?.parent_id ?? null);

  const own = category ? getCategoryAndDescendantIds(categoryTree, category.id) : new Set<number>();
  const hasChildren = own.size > 1;
  // One level deep is enough for a personal budget, and keeps every list readable.
  const parents = categories.filter(
    (item) => item.parent_id == null && item.classification === kind && !own.has(item.id),
  );
  const parentName = categories.find((item) => item.id === category?.parent_id)?.name;
  // The starting categories use some icons that aren't in the short list.
  const iconOptions = ICON_OPTIONS.some((option) => option.value === category?.icon)
    ? ICON_OPTIONS
    : [
        ...(category?.icon ? [{ value: category.icon, label: "Current icon" }] : []),
        ...ICON_OPTIONS,
      ];
  const isPending = add.isPending || update.isPending;

  const save = () => {
    const trimmed = name.trim();
    if (!trimmed || isPending) return;
    const values = { name: trimmed, color, icon, classification: kind, parent_id: parentId };
    if (category) update.mutate({ id: category.id, category: values }, { onSuccess: onClose });
    else add.mutate(values, { onSuccess: onClose });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <DialogHeader>
            <DialogTitle>{category ? "Edit category" : "New category"}</DialogTitle>
            <DialogDescription className="sr-only">
              Name, color, icon and place of this category
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="category-name">Name</Label>
            <div className="flex items-center gap-3">
              <CategoryColorIcon color={color} icon={icon} size="lg" className="size-10 p-2.5" />
              <Input
                id="category-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={100}
                autoFocus={!category}
                required
              />
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            {!hasChildren && (
              <div className="space-y-2">
                <Label htmlFor="category-parent">Inside</Label>
                <Select
                  value={parentId == null ? TOP_LEVEL : String(parentId)}
                  onValueChange={(value) => setParentId(value === TOP_LEVEL ? null : Number(value))}
                >
                  <SelectTrigger id="category-parent">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={TOP_LEVEL}>No other category</SelectItem>
                    {parents.map((item) => (
                      <SelectItem key={item.id} value={String(item.id)}>
                        {item.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {!hasChildren && (
              <div className="space-y-2">
                <p className="text-sm leading-none font-medium">Used for</p>
                <div className="flex h-10 items-center">
                  <Segmented
                    label="Used for"
                    value={kind}
                    onChange={(value) => {
                      setKind(value);
                      setParentId(null);
                    }}
                    options={[
                      { value: "expense", label: "Money out" },
                      { value: "income", label: "Money in" },
                    ]}
                  />
                </div>
              </div>
            )}
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-medium">Color</legend>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(2rem,1fr))] gap-1.5">
              {PRESET_COLORS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  aria-label={`Color ${preset}`}
                  aria-pressed={preset === color.toLowerCase()}
                  onClick={() => setColor(preset)}
                  className={cn(
                    "focus-visible:ring-ring mx-auto size-7 cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                    preset === color.toLowerCase() &&
                      "ring-foreground ring-offset-background ring-2 ring-offset-2",
                  )}
                  style={{ backgroundColor: preset }}
                />
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-sm font-medium">Icon</legend>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(2.25rem,1fr))] gap-1">
              {iconOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-label={option.label}
                  aria-pressed={option.value === icon}
                  title={option.label}
                  onClick={() => setIcon(option.value)}
                  className={cn(
                    "focus-visible:ring-ring text-muted-foreground hover:bg-accent hover:text-foreground flex size-9 cursor-pointer items-center justify-center rounded-lg outline-none focus-visible:ring-2",
                    option.value === icon &&
                      "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground",
                  )}
                >
                  {createElement(categoryIcon(option.value), { className: "size-4.5" })}
                </button>
              ))}
            </div>
          </fieldset>

          <DialogFooter className="gap-2 sm:justify-between">
            {category ? (
              <ConfirmDialog
                title={`Delete ${category.name}?`}
                description={
                  parentName
                    ? `Its transactions will move to ${parentName}.`
                    : "Its transactions won't be deleted, but they'll need a new category."
                }
                action="Delete category"
                onConfirm={() => remove.mutateAsync(category.id).then(onClose)}
              >
                <Button type="button" variant="ghost" className="text-destructive">
                  Delete
                </Button>
              </ConfirmDialog>
            ) : (
              <span />
            )}
            <Button type="submit" disabled={!name.trim()} pending={isPending}>
              {category ? "Save" : "Add category"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
