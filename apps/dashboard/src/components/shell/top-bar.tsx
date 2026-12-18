import { Eye, EyeOff, FileUp, Landmark, PanelLeft, Plus, ReceiptText, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDialog } from "@/hooks/useDialog";
import { useStore } from "@/lib/store";

import { UserAvatar, UserMenu } from "./user-menu";

export function TopBar() {
  const toggleSidebar = useStore((state) => state.toggleSidebar);
  const amountsHidden = useStore((state) => state.amountsHidden);
  const toggleAmounts = useStore((state) => state.toggleAmounts);
  const { open: openCommand } = useDialog("command");
  const { open: openAddAccount } = useDialog("addAccount");
  const { open: openAddTransaction } = useDialog("addTransaction");
  const { open: openImport } = useDialog("import");
  const amountsLabel = amountsHidden ? "Show amounts" : "Hide amounts";

  return (
    <header className="bg-background/90 sticky top-0 z-20 flex h-14 shrink-0 items-center gap-1 px-4 backdrop-blur md:px-5">
      <div className="md:hidden">
        <UserMenu side="bottom">
          <button type="button" aria-label="Your account" className="mr-2 block rounded-full">
            <UserAvatar />
          </button>
        </UserMenu>
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground mr-1 hidden size-9 md:inline-flex"
        onClick={toggleSidebar}
        aria-label="Show or hide the sidebar"
      >
        <PanelLeft />
      </Button>
      <button
        type="button"
        onClick={() => openCommand({ pages: [] })}
        className="bg-muted text-muted-foreground hover:bg-accent focus-visible:ring-ring flex h-9 w-full max-w-md cursor-pointer items-center gap-2 rounded-lg px-3 text-sm outline-none focus-visible:ring-2"
      >
        <Search className="size-4" />
        <span className="truncate">Search</span>
        <kbd className="ml-auto hidden font-sans text-xs sm:block">⌘K</kbd>
      </button>
      <div className="ml-auto flex items-center gap-1 pl-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-9"
              onClick={toggleAmounts}
              aria-label={amountsLabel}
            >
              {amountsHidden ? <EyeOff /> : <Eye />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{amountsLabel}</TooltipContent>
        </Tooltip>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" className="size-9" aria-label="Add">
              <Plus />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onSelect={() => openAddTransaction({})}>
              <ReceiptText className="mr-2 size-4" />
              Add transaction
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => openImport({})}>
              <FileUp className="mr-2 size-4" />
              Import a statement
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => openAddAccount()}>
              <Landmark className="mr-2 size-4" />
              Add account
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
