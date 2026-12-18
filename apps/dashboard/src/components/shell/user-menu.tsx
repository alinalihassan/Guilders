import { useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { Keyboard, LogOut, Moon, Settings, Sun } from "lucide-react";
import type { ReactNode } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Shortcut } from "@/components/ui/kbd";
import { useDialog } from "@/hooks/useDialog";
import { authClient } from "@/lib/auth-client";
import { useUser } from "@/lib/queries/useUser";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

export function UserAvatar({ className }: { className?: string }) {
  const { data: user } = useUser();
  const name = String(user?.name || user?.email || "");
  return (
    <span
      className={cn(
        "bg-primary text-primary-foreground flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-medium uppercase",
        className,
      )}
    >
      {name.charAt(0) || "\u00a0"}
    </span>
  );
}

export function UserMenu({
  children,
  side = "top",
}: {
  children: ReactNode;
  side?: "top" | "bottom";
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { resolvedTheme, setTheme } = useTheme();
  const { open: openShortcuts } = useDialog("shortcuts");
  const dark = resolvedTheme === "dark";

  const signOut = async () => {
    // The session may already be gone, so leave either way.
    await authClient.signOut().catch(() => undefined);
    await router.navigate({ to: "/login", search: {}, replace: true });
    queryClient.clear();
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent side={side} align="start" className="w-60">
        <DropdownMenuItem asChild>
          <Link to="/settings/account">
            <Settings className="mr-2 size-4" />
            Settings
            <Shortcut keys={["g", "s"]} />
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem className="max-md:hidden" onSelect={() => openShortcuts()}>
          <Keyboard className="mr-2 size-4" />
          Keyboard shortcuts
          <Shortcut keys={["?"]} />
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme(dark ? "light" : "dark")}>
          {dark ? <Sun className="mr-2 size-4" /> : <Moon className="mr-2 size-4" />}
          {dark ? "Light mode" : "Dark mode"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut}>
          <LogOut className="mr-2 size-4" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
