import { Check } from "lucide-react";

import { Panel } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
import { useDialog } from "@/hooks/useDialog";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useTransactionSearch } from "@/lib/queries/useTransactions";
import { useStore } from "@/lib/store";

/** The first few things to do. Goes away once they're done or dismissed. */
export function SetupChecklist() {
  const dismissed = useStore((state) => state.setupDismissed);
  const dismiss = useStore((state) => state.dismissSetup);
  const { open: openAddAccount } = useDialog("addAccount");
  const { open: openImport } = useDialog("import");
  const { data: accounts } = useAccounts();
  // The same as the latest transactions on this page, so it is only asked for once.
  const { data: transactions } = useTransactionSearch({}, { limit: 8 });

  if (dismissed || !accounts || !transactions) return null;
  const hasTransactions = transactions.total > 0;
  if (accounts.length > 0 && hasTransactions) return null;

  const steps = [
    {
      title: "Add an account",
      text: "A bank account, investments, a house or a loan. Only a name and today's balance.",
      done: accounts.length > 0,
      action: { label: "Add account", run: () => openAddAccount() },
    },
    {
      title: "Import a bank statement",
      text: "Guilders works out merchants, categories, transfers and refunds for you.",
      done: hasTransactions,
      action: { label: "Import a statement", run: () => openImport({}) },
    },
    {
      title: "Sort what's left",
      text: "Put a category on the few it wasn't sure about. It remembers for next time.",
      // Comes after this list is gone: Home then links to what needs a category.
      done: false,
      action: null,
    },
  ];
  const current = steps.findIndex((step) => !step.done);

  return (
    <Panel
      title="Get set up"
      action={
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={dismiss}>
          Hide
        </Button>
      }
    >
      <ol className="grid gap-4 sm:grid-cols-3 sm:gap-6">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-3">
            <span
              className={
                step.done
                  ? "bg-primary text-primary-foreground flex size-6 shrink-0 items-center justify-center rounded-full"
                  : "text-muted-foreground flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium"
              }
            >
              {step.done ? <Check className="size-3.5" aria-label="Done" /> : index + 1}
            </span>
            <div>
              <p className="text-sm font-medium">{step.title}</p>
              <p className="text-muted-foreground mt-0.5 text-sm text-pretty">{step.text}</p>
              {index === current && step.action && (
                <Button size="sm" className="mt-3" onClick={step.action.run}>
                  {step.action.label}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
