import { useNavigate } from "@tanstack/react-router";
import { FileUp, Landmark, ReceiptText, Settings } from "lucide-react";
import { useDeferredValue, useState } from "react";

import { AccountIcon } from "@/components/accounts/account-icon";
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
import { formatDay } from "@/lib/date-range";
import { NAVIGATION, SETTINGS_PAGES } from "@/lib/navigation";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useTransactionSearch } from "@/lib/queries/useTransactions";

export function CommandMenu() {
  const { isOpen, close } = useDialog("command");
  const { open: openAddAccount } = useDialog("addAccount");
  const { open: openAddTransaction } = useDialog("addTransaction");
  const { open: openEdit } = useDialog("editTransaction");
  const { open: openImport } = useDialog("import");
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search.trim());
  const navigate = useNavigate();
  const { data: accounts } = useAccounts();
  const { data: found, isFetching } = useTransactionSearch(
    { q: query },
    { limit: 6, enabled: query.length >= 2 },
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
              value="all-matching-transactions"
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
              .filter((account) => account.parent == null)
              .map((account) => (
                <CommandItem
                  key={account.id}
                  value={`${account.name} ${account.id}`}
                  onSelect={run(() =>
                    navigate({ to: "/accounts/$id", params: { id: String(account.id) } }),
                  )}
                >
                  <AccountIcon account={account} className="mr-2 size-6" />
                  {account.name}
                </CommandItem>
              ))}
          </CommandGroup>
        )}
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
