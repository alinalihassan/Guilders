import type { Rule, RuleOverview } from "@guilders/api/types";
import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowRight, ArrowUp, Pencil, Plus, Trash2, Workflow } from "lucide-react";

import { CategoryBadge } from "@/components/common/category-badge";
import { EmptyState, ErrorState } from "@/components/common/empty-state";
import { Panel } from "@/components/common/panel";
import { SettingsPage } from "@/components/settings/settings-page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useDialog } from "@/hooks/useDialog";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import {
  useRemoveRule,
  useReorderRules,
  useRules,
  useRulesOverview,
  useToggleRule,
} from "@/lib/queries/useRules";
import { useTags } from "@/lib/queries/useTags";
import { conditionParts, EMPTY_DRAFT } from "@/lib/rules";
import { cn } from "@/lib/utils";

const count = new Intl.NumberFormat();
const amount = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const payments = (total: number) => (total === 1 ? "1 payment" : `${count.format(total)} payments`);

export function RulesForm() {
  const { data: rules, isLoading, isError, refetch } = useRules();
  const { data: overview } = useRulesOverview();
  const { open } = useDialog("rule");

  return (
    <SettingsPage
      title="Rules"
      description="Say once where a payment belongs, and it goes there every time. Rules come before anything Guilders works out by itself, and never change a payment you sorted yourself."
      action={
        <Button onClick={() => open({})} size="sm">
          <Plus />
          New rule
        </Button>
      }
    >
      {isLoading ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : isError ? (
        <ErrorState what="your rules" onRetry={() => void refetch()} />
      ) : !rules?.length ? (
        <EmptyState
          icon={Workflow}
          title="No rules yet"
          description="Most payments are sorted without one. A rule is for what only you know, such as “everything from my landlord is Rent”."
        >
          <Button variant="outline" onClick={() => open({})}>
            <Plus />
            New rule
          </Button>
        </EmptyState>
      ) : (
        <RuleList rules={rules} />
      )}
      {overview && overview.suggestions.length > 0 && (
        <Suggestions suggestions={overview.suggestions} />
      )}
      {overview && <Sources sources={overview.sources} />}
    </SettingsPage>
  );
}

function RuleList({ rules }: { rules: Rule[] }) {
  const { data: categories } = useCategories();
  const { data: tags } = useTags();
  const { data: accounts } = useAccounts();
  const { open } = useDialog("rule");
  const { mutate: toggle } = useToggleRule();
  const { mutate: remove } = useRemoveRule();
  const { mutate: reorder, isPending: isMoving } = useReorderRules();

  const move = (index: number, by: -1 | 1) => {
    const ids = rules.map((rule) => rule.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + by, 0, id!);
    reorder(ids);
  };

  return (
    <Panel className="p-0">
      <p className="text-muted-foreground border-b px-5 py-3 text-sm">
        {rules.length === 1
          ? "Your rule."
          : "Tried from the top. The first one that fits chooses the category and the name; tags add up."}
      </p>
      <ol className="divide-y">
        {rules.map((rule, index) => {
          const category = categories?.find((item) => item.id === rule.set_category_id);
          const tagNames = rule.tag_ids
            .map((id) => tags?.find((item) => item.id === id)?.name)
            .filter(Boolean);
          const when = conditionParts(rule, {
            money: (value) => amount.format(value),
            accountName: (id) => accounts?.find((item) => item.id === id)?.name,
          });
          const hasNothingToDo = !rule.set_category_id && !rule.rename_merchant && !tagNames.length;
          return (
            <li key={rule.id} className="flex items-start gap-3 px-5 py-4">
              {rules.length > 1 && (
                <div className="-my-1 -ml-2 flex shrink-0 flex-col">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    aria-label="Try this rule earlier"
                    disabled={index === 0 || isMoving}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    aria-label="Try this rule later"
                    disabled={index === rules.length - 1 || isMoving}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown />
                  </Button>
                </div>
              )}
              <div className={cn("min-w-0 flex-1 text-sm", !rule.enabled && "opacity-55")}>
                <p className="text-pretty">
                  <span className="text-muted-foreground">When a payment </span>
                  <span className="font-medium">{when.join(", ") || "is anything at all"}</span>
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <ArrowRight className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
                  {category && <CategoryBadge category={category} />}
                  {rule.rename_merchant && (
                    <span>
                      <span className="text-muted-foreground">call it </span>
                      {rule.rename_merchant}
                    </span>
                  )}
                  {tagNames.length > 0 && (
                    <span>
                      <span className="text-muted-foreground">tag </span>
                      {tagNames.join(", ")}
                    </span>
                  )}
                  {hasNothingToDo && (
                    <span className="text-muted-foreground">
                      Nothing: its category is gone. Change it or delete it.
                    </span>
                  )}
                </div>
                <p className="text-muted-foreground mt-1.5 text-xs">
                  {!rule.enabled
                    ? "Switched off"
                    : rule.set_category_id == null
                      ? "Applies to new and past payments"
                      : rule.decided
                        ? `Files ${payments(rule.decided)} now`
                        : "No payment fits yet"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Switch
                  className="mr-2"
                  checked={rule.enabled}
                  aria-label={rule.enabled ? "Switch this rule off" : "Switch this rule on"}
                  onCheckedChange={(enabled) => toggle({ id: rule.id, enabled })}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-9"
                  aria-label="Change rule"
                  onClick={() => open({ rule })}
                >
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-9"
                  aria-label="Delete rule"
                  onClick={() => remove(rule)}
                >
                  <Trash2 />
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

function Suggestions({ suggestions }: { suggestions: RuleOverview["suggestions"] }) {
  const { open } = useDialog("rule");
  return (
    <Panel title="Worth a rule" className="pb-2">
      <p className="text-muted-foreground -mt-2 mb-2 text-sm">
        These keep coming back and nothing could tell where they belong.
      </p>
      <ul className="divide-y">
        {suggestions.map((item) => (
          <li
            key={`${item.direction}:${item.text}`}
            className="flex items-center justify-between gap-3 py-2.5"
          >
            <div className="min-w-0 text-sm">
              <p className="truncate font-medium">{item.text}</p>
              <p className="text-muted-foreground text-xs">
                {payments(item.count)} {item.direction === "spending" ? "out" : "in"}, no category
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() =>
                open({
                  draft: {
                    ...EMPTY_DRAFT,
                    text: item.text,
                    hasAmount: true,
                    direction: item.direction,
                  },
                })
              }
            >
              Make a rule
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const STEPS: { key: keyof RuleOverview["sources"]; name: string; what: string }[] = [
  { key: "user", name: "You", what: "What you choose is never changed." },
  { key: "rule", name: "Your rules", what: "The rules on this page." },
  { key: "history", name: "Your earlier choices", what: "Where you put the same shop before." },
  {
    key: "known",
    name: "Known shops",
    what: "A built-in list of shops and words, and your bank’s own category.",
  },
  {
    key: "ai",
    name: "A guess",
    what: "For shops nothing else knew. A model gets the name only, never the amount or who paid.",
  },
];

/** Who decided the category of the payments so far, in the order they get a say. */
function Sources({ sources }: { sources: RuleOverview["sources"] }) {
  const total = Object.values(sources).reduce((sum, value) => sum + value, 0);
  if (!total) return null;
  const most = Math.max(...STEPS.map((step) => sources[step.key]), 1);
  return (
    <Panel title="How a category is chosen">
      <p className="text-muted-foreground -mt-2 mb-4 text-sm">
        In this order. The first that knows, decides, and the numbers say how many of your payments
        each one sorted.
      </p>
      <ol className="grid gap-3.5">
        {STEPS.map((step, index) => (
          <li key={step.key} className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] gap-x-3">
            <span className="text-muted-foreground text-sm tabular-nums">{index + 1}</span>
            <div className="min-w-0">
              <p className="text-sm font-medium">{step.name}</p>
              <p className="text-muted-foreground text-xs text-pretty">{step.what}</p>
              <div className="mt-1.5 h-1.5" aria-hidden>
                <div
                  className="bg-primary/70 h-full min-w-1 rounded-full"
                  style={{
                    width: `${(sources[step.key] / most) * 100}%`,
                    visibility: sources[step.key] ? "visible" : "hidden",
                  }}
                />
              </div>
            </div>
            <span className="text-sm font-medium tabular-nums">
              {count.format(sources[step.key])}
            </span>
          </li>
        ))}
      </ol>
      {sources.none > 0 && (
        <p className="text-muted-foreground mt-4 border-t pt-4 text-sm">
          {payments(sources.none)} still {sources.none === 1 ? "has" : "have"} no category.{" "}
          <Link
            to="/transactions"
            search={{ review: true }}
            className="text-foreground font-medium underline-offset-4 hover:underline"
          >
            Sort them
          </Link>
        </p>
      )}
    </Panel>
  );
}
