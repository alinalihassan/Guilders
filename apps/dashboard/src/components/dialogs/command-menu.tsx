import { useNavigate } from "@tanstack/react-router";
import {
  Eye,
  EyeOff,
  FileUp,
  Landmark,
  Moon,
  ReceiptText,
  Settings,
  Sun,
  Workflow,
} from "lucide-react";
import { useDeferredValue, useState } from "react";

import { AccountIcon } from "@/components/accounts/account-icon";
import { CategoryColorIcon } from "@/components/common/category-color-icon";
import { MerchantLogo } from "@/components/common/merchant-logo";
import { Money } from "@/components/common/money";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Shortcut } from "@/components/ui/kbd";
import { useDialog } from "@/hooks/useDialog";
import { useThemeTransition } from "@/hooks/useThemeTransition";
import { formatDay } from "@/lib/date-range";
import { NAVIGATION, SETTINGS_PAGES } from "@/lib/navigation";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import { useTransactionSearch } from "@/lib/queries/useTransactions";
import { useStore } from "@/lib/store";

export function CommandMenu() {
  const { isOpen, close } = useDialog("command");
  const { open: openAddAccount } = useDialog("addAccount");
  const { open: openRule } = useDialog("rule");
  const { open: openAddTransaction } = useDialog("addTransaction");
  const { open: openEdit } = useDialog("editTransaction");
  const { open: openImport } = useDialog("import");
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search.trim());
  const navigate = useNavigate();
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const amountsHidden = useStore((state) => state.amountsHidden);
  const toggleAmounts = useStore((state) => state.toggleAmounts);
  const { resolvedTheme, setTheme } = useThemeTransition();
  const isDark = resolvedTheme === "dark";
  const { data: found, isFetching } = useTransactionSearch(
    { q: query },
    { limit: 5, enabled: query.length >= 2 },
  );

  // Close first, so focus has somewhere to go when the next dialog opens.
  const run = (action: () => void) => () => {
    close();
    setTimeout(action, 40);
  };

  return (
    <CommandDialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <CommandInput
        value={search}
        onValueChange={setSearch}
        placeholder="Search transactions, accounts and pages"
      />
      <CommandList className="max-h-[420px] pb-2">
        {!found?.items.length && (
          <CommandEmpty>
            {isFetching ? "Searching…" : `Nothing matches “${search.trim()}”.`}
          </CommandEmpty>
        )}
        {query.length >= 2 && !!categories?.length && (
          <CommandGroup heading="Categories">
            {categories.map((category) => (
              <CommandItem
                key={category.id}
                value={`category ${category.name} ${category.id}`}
                onSelect={run(() =>
                  navigate({ to: "/transactions", search: { category: category.id } }),
                )}
              >
                <CategoryColorIcon category={category} className="mr-2" />
                {category.name}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {query.length >= 2 && !!found?.items.length && (
          <CommandGroup heading="Transactions" forceMount>
            {found.items.map((item) => (
              <CommandItem
                key={item.id}
                forceMount
                value={`transaction-${item.id}`}
                onSelect={run(() => openEdit({ transaction: item }))}
              >
                <MerchantLogo
                  name={item.title}
                  logoUrl={item.merchant?.logo_url}
                  className="mr-2 size-6 text-xs"
                />
                <span className="min-w-0 flex-1 truncate">{item.title}</span>
                <span className="text-muted-foreground mx-3 text-xs">
                  {formatDay(String(item.timestamp))}
                </span>
                <Money value={item.amount} currency={item.currency} signed />
              </CommandItem>
            ))}
            <CommandItem
              forceMount
              value="transaction-all"
              onSelect={run(() => navigate({ to: "/transactions", search: { q: query } }))}
            >
              <ReceiptText className="text-muted-foreground mr-2" />
              Show all {found.total} matching “{query}”
            </CommandItem>
          </CommandGroup>
        )}
        <CommandGroup heading="Add">
          <CommandItem onSelect={run(() => openAddTransaction({}))}>
            <ReceiptText className="text-muted-foreground mr-2" />
            Add transaction
            <Shortcut keys={["n"]} />
          </CommandItem>
          <CommandItem onSelect={run(() => openImport({}))}>
            <FileUp className="text-muted-foreground mr-2" />
            Import a statement
            <Shortcut keys={["i"]} />
          </CommandItem>
          <CommandItem onSelect={run(() => openAddAccount())}>
            <Landmark className="text-muted-foreground mr-2" />
            Add account
          </CommandItem>
          <CommandItem value="Add rule, new rule" onSelect={run(() => openRule({}))}>
            <Workflow className="text-muted-foreground mr-2" />
            Add rule
          </CommandItem>
        </CommandGroup>
        <CommandGroup heading="Go to">
          {NAVIGATION.map((item) => (
            <CommandItem key={item.to} onSelect={run(() => navigate({ to: item.to }))}>
              <item.icon className="text-muted-foreground mr-2" />
              {item.label}
              <Shortcut keys={["g", item.key]} />
            </CommandItem>
          ))}
        </CommandGroup>
        {!!accounts?.length && (
          <CommandGroup heading="Accounts">
            {accounts
              .filter((account) => account.parent == null || query.length >= 2)
              .map((account) => (
                <CommandItem
                  key={account.id}
                  value={`${account.name} ${account.id}`}
                  onSelect={run(() =>
                    navigate({ to: "/accounts/$id", params: { id: String(account.id) } }),
                  )}
                >
                  <AccountIcon account={account} className="mr-2 size-6" />
                  <span className="min-w-0 flex-1 truncate">{account.name}</span>
                  <Money
                    value={account.value}
                    currency={account.currency}
                    cents={false}
                    className="text-muted-foreground"
                  />
                </CommandItem>
              ))}
          </CommandGroup>
        )}
        <CommandGroup heading="View">
          <CommandItem value="Hide or show amounts" onSelect={run(toggleAmounts)}>
            {amountsHidden ? (
              <Eye className="text-muted-foreground mr-2" />
            ) : (
              <EyeOff className="text-muted-foreground mr-2" />
            )}
            {amountsHidden ? "Show amounts" : "Hide amounts"}
            <Shortcut keys={["h"]} />
          </CommandItem>
          <CommandItem
            value="Switch to dark or light theme"
            onSelect={run(() => setTheme(isDark ? "light" : "dark"))}
          >
            {isDark ? (
              <Sun className="text-muted-foreground mr-2" />
            ) : (
              <Moon className="text-muted-foreground mr-2" />
            )}
            Switch to {isDark ? "light" : "dark"}
          </CommandItem>
        </CommandGroup>
        <CommandGroup heading="Settings">
          {SETTINGS_PAGES.map((item) => (
            <CommandItem
              key={item.to}
              value={`Settings ${item.label}`}
              onSelect={run(() => navigate({ to: item.to }))}
            >
              <Settings className="text-muted-foreground mr-2" />
              {item.label}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
