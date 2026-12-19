import { Check, Copy } from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

/** Numbered instructions, read beside the other site. */
export function Steps({ children }: { children: ReactNode }) {
  return (
    <ol className="text-muted-foreground [&>li]:before:bg-muted [&>li]:before:text-foreground grid grid-cols-1 gap-4 text-sm [counter-reset:step] [&>li]:relative [&>li]:min-h-6 [&>li]:pt-0.5 [&>li]:pl-9 [&>li]:text-pretty [&>li]:[counter-increment:step] [&>li]:before:absolute [&>li]:before:top-0 [&>li]:before:left-0 [&>li]:before:flex [&>li]:before:size-6 [&>li]:before:items-center [&>li]:before:justify-center [&>li]:before:rounded-full [&>li]:before:text-xs [&>li]:before:font-medium [&>li]:before:content-[counter(step)]">
      {children}
    </ol>
  );
}

export function SiteLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-foreground font-medium underline underline-offset-4"
    >
      {children}
    </a>
  );
}

/** Something to fill in elsewhere. The whole row copies it. */
export function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Your browser didn't allow copying. Select the text instead.");
    }
  };
  return (
    <div className="flex items-center gap-3 py-1 pr-1 pl-3">
      <span className="text-muted-foreground w-24 shrink-0 text-xs">{label}</span>
      <span className="text-foreground min-w-0 flex-1 truncate text-sm select-all" title={value}>
        {value}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8 shrink-0"
        aria-label={`Copy ${label.toLowerCase()}`}
        onClick={copy}
      >
        {copied ? <Check className="text-positive" /> : <Copy />}
      </Button>
    </div>
  );
}
