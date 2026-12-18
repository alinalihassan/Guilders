import type { Category } from "@guilders/api/types";
import { createFileRoute } from "@tanstack/react-router";
import { ChevronRight, Plus } from "lucide-react";
import { useState } from "react";

import { CategoryColorIcon } from "@/components/common/category-color-icon";
import { ErrorState } from "@/components/common/empty-state";
import { Panel } from "@/components/common/panel";
import { SettingsPage } from "@/components/settings/settings-page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCategories } from "@/lib/queries/useCategories";
import { flattenCategoryTree } from "@/lib/utils/category-tree";

import { CategoryDialog } from "./-category-dialog";

export const Route = createFileRoute("/(pages)/(protected)/settings/categories/")({
  head: () => ({ meta: [{ title: "Categories · Guilders" }] }),
  component: CategoriesPage,
});

const SECTIONS = [
  { classification: "expense", title: "Money out" },
  { classification: "income", title: "Money in" },
] as const;

function CategoriesPage() {
  const { categoryTree, isLoading, isError, refetch } = useCategories();
  const [editing, setEditing] = useState<{
    category: Category | null;
    classification: "income" | "expense";
  } | null>(null);
  const all = flattenCategoryTree(categoryTree, { withDepth: true });

  return (
    <SettingsPage
      title="Categories"
      action={
        <Button size="sm" onClick={() => setEditing({ category: null, classification: "expense" })}>
          <Plus />
          New category
        </Button>
      }
    >
      {isError ? (
        <ErrorState what="your categories" onRetry={() => void refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : (
        SECTIONS.map(({ classification, title }) => {
          const list = all.filter((item) => item.classification === classification);
          return (
            <Panel key={classification} title={title}>
              {list.length === 0 && (
                <p className="text-muted-foreground text-sm">No categories here yet.</p>
              )}
              <ul className="-mx-2">
                {list.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setEditing({ category: item, classification })}
                      style={{ paddingLeft: 8 + (item.depth ?? 0) * 28 }}
                      className="group hover:bg-accent focus-visible:ring-ring flex w-full cursor-pointer items-center gap-3 rounded-lg py-1.5 pr-2 text-left text-sm outline-none focus-visible:ring-2"
                    >
                      <CategoryColorIcon category={item} size="lg" />
                      <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span>
                      <ChevronRight
                        aria-hidden
                        className="text-muted-foreground size-4 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
          );
        })
      )}
      {editing && (
        <CategoryDialog
          key={editing.category?.id ?? "new"}
          {...editing}
          onClose={() => setEditing(null)}
        />
      )}
    </SettingsPage>
  );
}
