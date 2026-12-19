import type { Category } from "@guilders/api/types";
import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";

import { CategoryColorIcon } from "@/components/common/category-color-icon";
import { ErrorState } from "@/components/common/empty-state";
import { InlineNumber } from "@/components/common/inline-fields";
import { Money } from "@/components/common/money";
import { Panel } from "@/components/common/panel";
import { SettingsPage } from "@/components/settings/settings-page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { currencyDigits } from "@/lib/money";
import { useCategories } from "@/lib/queries/useCategories";
import { useSetBudgets } from "@/lib/queries/useInsights";
import { useUser } from "@/lib/queries/useUser";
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
  const { data: user } = useUser();
  const { categoryTree, isLoading, isError, refetch } = useCategories();
  const [editing, setEditing] = useState<{
    category: Category | null;
    classification: "income" | "expense";
  } | null>(null);
  const all = flattenCategoryTree(categoryTree, { withDepth: true });

  return (
    <SettingsPage
      title="Categories"
      description="What your payments are sorted into. Money out can have a monthly budget."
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
                  <li
                    key={item.id}
                    className="group hover:bg-accent flex items-center rounded-lg pr-2"
                  >
                    <button
                      type="button"
                      onClick={() => setEditing({ category: item, classification })}
                      style={{ paddingLeft: 8 + (item.depth ?? 0) * 28 }}
                      className="focus-visible:ring-ring flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg py-1.5 pr-2 text-left text-sm outline-none focus-visible:ring-2"
                    >
                      <CategoryColorIcon category={item} size="lg" />
                      <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span>
                    </button>
                    {classification === "expense" && (
                      <Budget category={item} currency={user?.currency ?? "EUR"} />
                    )}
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

function Budget({ category, currency }: { category: Category; currency: string }) {
  const { mutate } = useSetBudgets();
  const budget = Number(category.monthly_budget) || null;
  const digits = currencyDigits(currency);
  const save = (amount: string | null) => mutate([{ category_id: category.id, budget: amount }]);
  return (
    <div className="w-32 shrink-0">
      <InlineNumber
        value={budget}
        label={`the monthly budget for ${category.name}`}
        decimals={digits}
        // Emptying it, or typing zero, takes the budget away again.
        onSave={(next) => save(next > 0 ? next.toFixed(digits) : null)}
        onClear={() => save(null)}
        className="hover:bg-background h-8 w-full text-right text-sm"
      >
        {budget ? (
          <>
            <Money value={budget} currency={currency} cents={budget % 1 !== 0} />
            <span className="text-muted-foreground"> a month</span>
          </>
        ) : (
          <span className="text-muted-foreground opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
            Add a budget
          </span>
        )}
      </InlineNumber>
    </div>
  );
}
