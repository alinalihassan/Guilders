import { FileUp } from "lucide-react";
import { useEffect, useState } from "react";

import { useDialog } from "@/hooks/useDialog";

/** Lets go of a file anywhere on the page to import it. */
export function DropStatement() {
  const [over, setOver] = useState(false);
  const { open } = useDialog("import");

  useEffect(() => {
    // Entering something inside the page also leaves what is around it, so count both.
    let depth = 0;
    const hasFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes("Files");
    const onEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth++;
      setOver(true);
    };
    const onLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setOver(false);
    };
    const onOver = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      // A field that takes files has already handled its own.
      const handled = event.defaultPrevented;
      event.preventDefault();
      depth = 0;
      setOver(false);
      const file = event.dataTransfer?.files[0];
      if (file && !handled) open({ file });
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
    };
  }, [open]);

  if (!over) return null;
  return (
    <div className="animate-in fade-in-0 bg-background/80 pointer-events-none fixed inset-0 z-50 p-4 backdrop-blur-sm duration-150">
      <div className="border-primary bg-primary/5 flex h-full flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed text-center">
        <FileUp className="text-primary mb-2 size-8" strokeWidth={1.75} />
        <p className="text-lg font-semibold tracking-tight">Drop it to import</p>
        <p className="text-muted-foreground text-sm">
          A CSV from your bank. You can check it before anything is added.
        </p>
      </div>
    </div>
  );
}
