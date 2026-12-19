import { useEffect, useRef } from "react";

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** "mod" is ⌘ on a Mac and Ctrl elsewhere. */
export function keyLabel(key: string): string {
  if (key === "mod") return isMac() ? "⌘" : "Ctrl";
  return (
    { shift: "⇧", enter: "↵", escape: "Esc", arrowup: "↑", arrowdown: "↓" }[key] ??
    key.toUpperCase()
  );
}

export function hasMod(event: KeyboardEvent | MouseEvent | React.MouseEvent): boolean {
  return event.metaKey || event.ctrlKey;
}

export function isTyping(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null;
  return !!target?.closest("input, textarea, select, [contenteditable=true]");
}

/** Typing, or a dialog or menu that handles its own keys. */
export function isBusy(event: KeyboardEvent): boolean {
  if (isTyping(event)) return true;
  return !!document.querySelector(
    "[role=dialog][data-state=open], [role=alertdialog][data-state=open], [role=menu][data-state=open], [role=listbox][data-state=open]",
  );
}

/** Listens while the component is on screen. Return true from the handler when it used the key. */
export function useKeys(
  handler: (event: KeyboardEvent) => boolean | void,
  /** Which events to leave alone. */
  ignore = isBusy,
) {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || ignore(event)) return;
      if (latest.current(event)) event.preventDefault();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [ignore]);
}
