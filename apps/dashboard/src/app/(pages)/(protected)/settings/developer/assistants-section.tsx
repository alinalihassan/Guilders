import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clientEnv } from "@/lib/env";

const ADDRESS = new URL("/mcp", clientEnv.VITE_API_URL).href;

/** The address an assistant connects to. It signs in through the browser, so there is no key. */
export function AssistantsSection() {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(ADDRESS);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Failed to copy to clipboard");
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Input
          readOnly
          value={ADDRESS}
          aria-label="MCP address"
          onFocus={(event) => event.target.select()}
          className="font-mono text-xs"
        />
        <Button variant="outline" size="icon" onClick={copy} aria-label="Copy the MCP address">
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        </Button>
      </div>
      <a
        href="https://docs.guilders.app/assistants"
        target="_blank"
        rel="noreferrer"
        className="text-muted-foreground hover:text-foreground inline-block text-sm underline underline-offset-4"
      >
        How to connect one
      </a>
    </div>
  );
}
