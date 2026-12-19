import { useNavigate } from "@tanstack/react-router";
import { useRef } from "react";

import { useDialog } from "@/hooks/useDialog";
import { NAVIGATION } from "@/lib/navigation";
import { hasMod, isTyping, useKeys } from "@/lib/shortcuts";
import { useStore } from "@/lib/store";
import { undoLast } from "@/lib/undo";

const SEQUENCE_MS = 1200;

/** Shortcuts that work on every page. Pages add their own with `useKeys`. */
export function Shortcuts() {
  const navigate = useNavigate();
  const toggleSidebar = useStore((state) => state.toggleSidebar);
  const toggleAmounts = useStore((state) => state.toggleAmounts);
  const { open: openShortcuts } = useDialog("shortcuts");
  const { open: openAddTransaction } = useDialog("addTransaction");
  const { open: openImport } = useDialog("import");
  const goPressedAt = useRef(0);

  // Also while a dialog is open, since changes are made there too.
  useKeys(
    (event) => hasMod(event) && !event.shiftKey && event.key.toLowerCase() === "z" && undoLast(),
    isTyping,
  );
  useKeys((event) => {
    const key = event.key.toLowerCase();
    if (hasMod(event) || event.altKey) return false;

    if (Date.now() - goPressedAt.current < SEQUENCE_MS) {
      goPressedAt.current = 0;
      if (key === "s") {
        void navigate({ to: "/settings/account" });
        return true;
      }
      const page = NAVIGATION.find((item) => item.key === key);
      if (page) {
        void navigate({ to: page.to });
        return true;
      }
    }
    if (event.repeat) return false;
    switch (key) {
      case "g":
        goPressedAt.current = Date.now();
        return true;
      case "n":
        openAddTransaction({});
        return true;
      case "i":
        openImport({});
        return true;
      case "h":
        toggleAmounts();
        return true;
      case "[":
        toggleSidebar();
        return true;
      case "?":
        openShortcuts();
        return true;
      default:
        return false;
    }
  });
  return null;
}
