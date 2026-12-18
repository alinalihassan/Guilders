import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { useDialog } from "@/hooks/useDialog";
import { NAVIGATION } from "@/lib/navigation";
import { keyLabel } from "@/lib/shortcuts";

const GROUPS: { title: string; keys: { does: string; keys: string[] }[] }[] = [
  {
    title: "Anywhere",
    keys: [
      { does: "Search", keys: ["mod", "k"] },
      { does: "Add transaction", keys: ["n"] },
      { does: "Import a statement", keys: ["i"] },
      { does: "Undo the last change", keys: ["mod", "z"] },
      { does: "Hide amounts", keys: ["h"] },
      { does: "Show or hide the sidebar", keys: ["["] },
    ],
  },
  {
    title: "Transactions",
    keys: [
      { does: "Move up and down", keys: ["arrowup", "arrowdown"] },
      { does: "Open", keys: ["enter"] },
      { does: "Select", keys: ["x"] },
      { does: "Extend the selection", keys: ["shift", "arrowdown"] },
      { does: "Select all", keys: ["mod", "a"] },
      { does: "Change category", keys: ["c"] },
      { does: "Mark as reviewed", keys: ["e"] },
      { does: "Delete the selected ones", keys: ["⌫"] },
      { does: "Find in transactions", keys: ["/"] },
      { does: "Clear the selection", keys: ["escape"] },
    ],
  },
  {
    title: "Go to",
    keys: [
      ...NAVIGATION.map((page) => ({ does: page.label, keys: ["g", page.key] })),
      { does: "Settings", keys: ["g", "s"] },
    ],
  },
];

export function ShortcutsDialog() {
  const { isOpen, close } = useDialog("shortcuts");
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent
        // Nothing to fill in, so the focus ring needn't sit on the close button.
        onOpenAutoFocus={(event) => event.preventDefault()}
        className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription className="sr-only">
            Everything you can do without a mouse
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-x-10 gap-y-6 pt-2 sm:grid-cols-2">
          {GROUPS.map((group) => (
            <section
              key={group.title}
              className={group.title === "Transactions" ? "sm:row-span-2" : ""}
            >
              <h3 className="text-muted-foreground mb-1.5 text-xs font-medium">{group.title}</h3>
              <dl className="text-sm">
                {group.keys.map((item) => (
                  <div key={item.does} className="flex items-center justify-between gap-4 py-1.5">
                    <dt>{item.does}</dt>
                    <dd className="flex gap-1">
                      {item.keys.map((key) => (
                        <Kbd key={key}>{keyLabel(key)}</Kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
