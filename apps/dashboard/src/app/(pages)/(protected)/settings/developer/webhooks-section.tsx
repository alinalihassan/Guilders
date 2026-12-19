import { Check, Copy, Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useCreateWebhook,
  useDeleteWebhook,
  useUpdateWebhook,
  useWebhooks,
  type Webhook,
} from "@/lib/queries/useWebhooks";

export function WebhooksSection() {
  const [url, setUrl] = useState("");
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [copyingSecret, setCopyingSecret] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { data: endpoints = [], isLoading } = useWebhooks();
  const createWebhook = useCreateWebhook();
  const updateWebhook = useUpdateWebhook();
  const deleteWebhook = useDeleteWebhook();

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      toast.error("URL is required");
      return;
    }
    setCreatedSecret(null);
    try {
      const created = await createWebhook.mutateAsync({ url: url.trim() });
      setCreatedSecret(created.secret);
      setUrl("");
      toast.success("Webhook endpoint created", {
        description: "Store the secret below; it will not be shown again.",
      });
    } catch {
      // Error already surfaced by hook
    }
  };

  const handleCopySecret = async () => {
    if (!createdSecret) return;
    setCopyingSecret(true);
    try {
      await navigator.clipboard.writeText(createdSecret);
      toast.success("Secret copied to clipboard");
    } catch {
      toast.error("Failed to copy to clipboard");
    }
    setTimeout(() => setCopyingSecret(false), 1000);
  };

  const handleToggle = async (endpoint: Webhook) => {
    try {
      await updateWebhook.mutateAsync({ id: endpoint.id, enabled: !endpoint.enabled });
    } catch {
      // Error already surfaced by hook
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteWebhook.mutateAsync(id);
      toast.success("Webhook endpoint deleted");
    } catch {
      // Error already surfaced by hook
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1 space-y-2">
          <Label htmlFor="webhook-url">URL</Label>
          <Input
            id="webhook-url"
            type="url"
            placeholder="https://your-server.com/webhooks/guilders"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={createWebhook.isPending}
          />
        </div>
        <Button type="submit" variant="outline" disabled={createWebhook.isPending}>
          {createWebhook.isPending && <Loader2 className="animate-spin" />}
          Add webhook
        </Button>
      </form>

      {createdSecret && (
        <div className="bg-muted space-y-2 rounded-lg p-4">
          <p className="text-sm font-medium">
            Copy your signing secret now. It won't be shown again.
          </p>
          <div className="flex gap-2">
            <Input readOnly value={createdSecret} className="font-mono text-xs" />
            <Button
              variant="outline"
              size="icon"
              onClick={handleCopySecret}
              disabled={copyingSecret}
              aria-label="Copy webhook secret"
              title="Copy webhook secret"
            >
              {copyingSecret ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      )}

      {isLoading ? (
        <Skeleton className="h-12" />
      ) : (
        endpoints.length > 0 && (
          <ul className="divide-y">
            {endpoints.map((ep) => (
              <li key={ep.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium break-all">{ep.url}</p>
                  <span
                    className={`mt-1 inline-block text-xs ${ep.enabled ? "text-positive" : "text-muted-foreground"}`}
                  >
                    {ep.enabled ? "Active" : "Paused"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleToggle(ep)}
                    disabled={updateWebhook.isPending}
                  >
                    {ep.enabled ? "Pause" : "Resume"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDelete(ep.id)}
                    disabled={deletingId !== null}
                    aria-label={`Delete webhook endpoint ${ep.url}`}
                    title="Delete webhook endpoint"
                  >
                    {deletingId === ep.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}
