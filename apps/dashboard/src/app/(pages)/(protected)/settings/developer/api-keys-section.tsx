import { Check, Copy, Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useCreateApiKey, useDeleteApiKey, useApiKeys } from "@/lib/queries/useApiKeys";

export function ApiKeysSection() {
  const [copying, setCopying] = useState(false);
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { data: keys = [], isLoading } = useApiKeys();
  const createApiKey = useCreateApiKey();
  const deleteApiKey = useDeleteApiKey();

  const hasApiKeys = keys.length > 0;

  const handleCopy = async () => {
    if (!generatedKey) return;
    setCopying(true);
    try {
      await navigator.clipboard.writeText(generatedKey);
      toast.success("Copied");
    } catch {
      toast.error("Failed to copy to clipboard");
    }
    setTimeout(() => setCopying(false), 1000);
  };

  const handleGenerate = async () => {
    try {
      const result = await createApiKey.mutateAsync({});
      setGeneratedKey(result.key);
      toast.success("API key made");
    } catch {
      // Error already surfaced by hook
    }
  };

  const handleDelete = async (keyId: string) => {
    setDeletingId(keyId);
    try {
      await deleteApiKey.mutateAsync(keyId);
      toast.success("API key deleted");
    } catch {
      // Error already surfaced by hook
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {generatedKey && (
        <div className="bg-muted space-y-2 rounded-lg p-4">
          <p className="text-sm font-medium">Copy your key now. It won't be shown again.</p>
          <div className="flex gap-2">
            <Input readOnly value={generatedKey} className="font-mono text-xs" />
            <Button
              variant="outline"
              size="icon"
              onClick={handleCopy}
              disabled={copying}
              aria-label="Copy the key"
            >
              {copying ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      )}

      {isLoading ? (
        <Skeleton className="h-12" />
      ) : (
        hasApiKeys && (
          <div className="divide-y">
            {keys.map((key) => (
              <div key={key.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{key.name || "API key"}</p>
                  <p className="text-muted-foreground truncate text-xs">
                    {key.prefix || "key"}-{key.start || key.id.slice(0, 8)}...
                  </p>
                </div>
                <ConfirmDialog
                  title="Delete this API key?"
                  description="Anything that uses it will stop working."
                  action="Delete key"
                  onConfirm={() => void handleDelete(key.id)}
                >
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Delete API key"
                    disabled={deletingId === key.id}
                  >
                    {deletingId === key.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </Button>
                </ConfirmDialog>
              </div>
            ))}
          </div>
        )
      )}

      <Button variant="outline" onClick={handleGenerate} disabled={createApiKey.isPending}>
        {createApiKey.isPending && <Loader2 className="animate-spin" />}
        New API key
      </Button>
    </div>
  );
}
