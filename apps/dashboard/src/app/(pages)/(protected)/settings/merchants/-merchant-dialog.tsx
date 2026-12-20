import type { Merchant } from "@guilders/api/types";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { MerchantLogo } from "@/components/common/merchant-logo";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFiles } from "@/lib/queries/useFiles";
import {
  useAddMerchant,
  useMerchants,
  useRemoveMerchant,
  useUpdateMerchant,
} from "@/lib/queries/useMerchants";

/** Add or change one merchant. Remount it (with `key`) for each merchant. */
export function MerchantDialog({
  merchant,
  onClose,
}: {
  merchant: Merchant | null;
  onClose: () => void;
}) {
  const add = useAddMerchant();
  const update = useUpdateMerchant();
  const remove = useRemoveMerchant();
  const [name, setName] = useState(merchant?.name ?? "");
  const [logoUrl, setLogoUrl] = useState(merchant?.logo_url ?? null);
  const fileInput = useRef<HTMLInputElement>(null);
  const { uploadFile, isUploading, getFileUrl } = useFiles({
    entityType: "merchant",
    entityId: merchant?.id ?? 0,
    onSuccess: (file) => setLogoUrl(getFileUrl(file.id)),
  });
  const { data: merchants } = useMerchants();
  const typed = name.trim().toLowerCase();
  const same = merchants?.find(
    (item) => item.id !== merchant?.id && item.name.toLowerCase() === typed,
  );
  const isPending = add.isPending || update.isPending || isUploading;

  const save = () => {
    const trimmed = name.trim();
    if (!trimmed || isPending) return;
    if (merchant) {
      update.mutate(
        { id: merchant.id, merchant: { name: trimmed, logo_url: logoUrl } },
        { onSuccess: onClose },
      );
    } else add.mutate({ name: trimmed }, { onSuccess: onClose });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <DialogHeader>
            <DialogTitle>{merchant ? "Edit merchant" : "New merchant"}</DialogTitle>
            <DialogDescription className="sr-only">
              Name and logo of this merchant
            </DialogDescription>
          </DialogHeader>
          {merchant && (
            <div className="flex items-center gap-4">
              <MerchantLogo
                key={logoUrl}
                name={name}
                logoUrl={logoUrl}
                className="size-14 text-lg"
              />
              <input
                ref={fileInput}
                type="file"
                className="hidden"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  uploadFile([file]).catch(() => toast.error("The logo couldn't be uploaded"));
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                pending={isUploading}
                onClick={() => fileInput.current?.click()}
              >
                <Upload />
                Change logo
              </Button>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="merchant-name">Name</Label>
            <Input
              id="merchant-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={200}
              autoFocus={!merchant}
              required
              aria-describedby={same ? "merchant-same" : undefined}
            />
            {same && (
              <p id="merchant-same" className="text-muted-foreground text-sm text-pretty">
                {merchant
                  ? `You already have ${same.name}. Saving moves all payments of ${merchant.name} there, and can’t be undone.`
                  : `You already have ${same.name}.`}
              </p>
            )}
          </div>
          {merchant && !!merchant.payments && (
            <Button variant="outline" className="w-full min-w-0 justify-between" asChild>
              <Link to="/transactions" search={{ merchant: merchant.id }}>
                <span className="truncate">
                  {merchant.payments === 1
                    ? "See the payment"
                    : `See all ${merchant.payments.toLocaleString()} payments`}
                </span>
                <ArrowRight />
              </Link>
            </Button>
          )}
          <DialogFooter className="gap-2 sm:justify-between">
            {merchant ? (
              <ConfirmDialog
                title={`Delete ${merchant.name}?`}
                description="Its transactions stay, and show the bank's description instead."
                action="Delete merchant"
                onConfirm={() => remove.mutateAsync(merchant.id).then(onClose)}
              >
                <Button type="button" variant="ghost" className="text-destructive">
                  Delete
                </Button>
              </ConfirmDialog>
            ) : (
              <span />
            )}
            <Button
              type="submit"
              disabled={!typed || isUploading || (!merchant && !!same)}
              pending={add.isPending || update.isPending}
            >
              {!merchant ? "Add merchant" : same ? "Put together" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
