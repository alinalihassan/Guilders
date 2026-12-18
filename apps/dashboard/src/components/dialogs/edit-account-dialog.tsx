import type { Account, UpdateAccount } from "@guilders/api/types";
import { Copy, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { AccountIcon } from "@/components/accounts/account-icon";
import { HouseRegionSelect } from "@/components/accounts/house-fields";
import { useDeleteAccount } from "@/components/accounts/use-delete-account";
import { CurrencySelect } from "@/components/common/currency-select";
import { FileUploader } from "@/components/common/file-uploader";
import { AutosaveText, InlineField, InlineNumber, QUIET } from "@/components/common/inline-fields";
import { Money } from "@/components/common/money";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useDialog } from "@/hooks/useDialog";
import {
  accountSource,
  type AccountSubtype,
  accountSubtypeLabels,
  accountSubtypes,
  canFollowHousePrices,
  walletAddress,
} from "@/lib/account-types";
import { currencyDigits, formatUnits, shortAddress } from "@/lib/money";
import { useAccount, useUpdateAccount } from "@/lib/queries/useAccounts";
import { useFiles } from "@/lib/queries/useFiles";
import { fetchHousePrices } from "@/lib/queries/useMarket";
import { useUser } from "@/lib/queries/useUser";

const UNIT_DECIMALS = 8;

function rescale(units: number, value: number, next: number): string {
  return ((units / value) * next).toFixed(UNIT_DECIMALS);
}

export function EditAccountDialog() {
  const { isOpen, data, close } = useDialog("editAccount");
  const account = data?.account;
  return (
    <Sheet open={isOpen && !!account} onOpenChange={(open) => !open && close()}>
      <SheetContent
        className="flex w-full flex-col gap-0 p-0 sm:max-w-md"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        {account && <Details key={account.id} initial={account} onClose={close} />}
      </SheetContent>
    </Sheet>
  );
}

function Details({ initial, onClose }: { initial: Account; onClose: () => void }) {
  const { data: account = initial } = useAccount(initial.id);
  const { mutate, isPending, isSuccess } = useUpdateAccount();
  const askToDelete = useDeleteAccount();
  const files = useFiles({ entityType: "account", entityId: account.id });
  const save = (change: UpdateAccount) => mutate({ id: account.id, account: change });

  // A bank decides everything but the notes.
  const isSynced = !!account.institution_connection_id;
  const isHouse = !!account.ticker?.startsWith("CBS:");
  const wallet = walletAddress(account);
  const isHolding = !isHouse && !!account.ticker && (!!wallet || Number(account.units) > 0);
  const canFollowHomes =
    isHouse || (account.subtype === "property" && account.currency === "EUR" && !isSynced);
  const { data: user } = useUser();
  const holdsOthers = !!account.children?.length;
  const value = Number(account.value);
  const units = Number(account.units ?? 0);
  const cost = account.cost == null ? null : Number(account.cost);

  /** Goes on from what the home is worth now, along with the region chosen. */
  const followHomes = async (symbol: string) => {
    if (!symbol) return save({ ticker: null, units: null });
    try {
      const { index_now: index } = await fetchHousePrices(symbol);
      save({ ticker: symbol, units: (value / index).toFixed(UNIT_DECIMALS) });
    } catch {
      toast.error("House prices can't be reached right now", { description: "Try again later." });
    }
  };

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-6 pb-6">
        <div className="flex items-center gap-3 pr-8">
          <AccountIcon account={account} className="size-12" />
          <div className="min-w-0">
            <SheetTitle className="truncate">{account.name}</SheetTitle>
            <SheetDescription>
              {(isHolding && account.ticker) || accountSource(account)}
            </SheetDescription>
          </div>
        </div>

        <div className="mt-5 text-3xl font-semibold tracking-tight">
          {isSynced || isHolding || holdsOthers ? (
            <Money value={value} currency={account.currency} smallCents />
          ) : (
            <InlineNumber
              value={value}
              label={`the value in ${account.currency}`}
              decimals={currencyDigits(account.currency)}
              // A home that follows prices goes on from the value you give it.
              onSave={(next) =>
                save(isHouse ? { units: rescale(units, value, next) } : { value: String(next) })
              }
              className="-mx-2"
            >
              <Money value={value} currency={account.currency} smallCents />
            </InlineNumber>
          )}
        </div>
        <p className="text-muted-foreground mt-1 text-sm">
          {isSynced
            ? "Kept up to date by the connection"
            : wallet
              ? "Follows the wallet and the market price"
              : isHolding
                ? "Follows the market price"
                : holdsOthers
                  ? "The total of what's in it"
                  : isHouse
                    ? "An estimate. Click it if you know better"
                    : "Click the amount to change it"}
        </p>

        <div className="mt-6 grid gap-0.5">
          {canFollowHomes && (isHouse || canFollowHousePrices(user)) && (
            <InlineField label="Follows">
              <HouseRegionSelect
                className={QUIET}
                value={account.ticker ?? ""}
                none="Nothing, I update it myself"
                onChange={followHomes}
              />
            </InlineField>
          )}
          {wallet && (
            <InlineField label="Wallet">
              <button
                type="button"
                title="Copy the address"
                className="hover:bg-muted focus-visible:ring-ring flex h-9 w-fit cursor-pointer items-center gap-2 rounded-md px-2 text-sm outline-none focus-visible:ring-2"
                onClick={() =>
                  navigator.clipboard.writeText(wallet).then(
                    () => toast.success("Address copied"),
                    () => toast.error("The address couldn't be copied"),
                  )
                }
              >
                {shortAddress(wallet)}
                <Copy className="text-muted-foreground size-3.5" />
              </button>
            </InlineField>
          )}
          {wallet && (
            <InlineField label="Units">
              <span className="px-2 text-sm">{formatUnits(units)}</span>
            </InlineField>
          )}
          {isHolding && !isSynced && !wallet && (
            <InlineField label="Units">
              <InlineNumber
                value={units}
                label="how many you own"
                decimals={8}
                positive
                onSave={(next) => save({ units: String(next) })}
                className="h-9 text-sm"
              >
                {formatUnits(units)}
              </InlineNumber>
            </InlineField>
          )}
          {(isHolding || account.subtype === "property") && !isSynced && (
            <InlineField label="Paid in total">
              <InlineNumber
                value={cost}
                label="what you paid in total"
                decimals={currencyDigits(account.currency)}
                onSave={(next) => save({ cost: String(next) })}
                className="h-9 text-sm"
              >
                {cost == null ? (
                  <span className="text-muted-foreground">Add what you paid</span>
                ) : (
                  <Money value={cost} currency={account.currency} />
                )}
              </InlineNumber>
            </InlineField>
          )}
          <InlineField label="Type">
            {isSynced || holdsOthers || account.parent != null ? (
              <span className="px-2 text-sm">
                {accountSubtypeLabels[account.subtype as AccountSubtype]}
              </span>
            ) : (
              <Select
                value={account.subtype}
                onValueChange={(subtype) =>
                  save({ subtype: subtype as NonNullable<UpdateAccount["subtype"]> })
                }
              >
                <SelectTrigger className={QUIET} aria-label="Type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {accountSubtypes.map((type) => (
                    <SelectItem key={type} value={type}>
                      {accountSubtypeLabels[type]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </InlineField>
          <InlineField label="Currency">
            {isSynced || isHolding || holdsOthers ? (
              <span className="px-2 text-sm">{account.currency}</span>
            ) : (
              <CurrencySelect
                className={QUIET}
                value={account.currency}
                onChange={(currency) => save({ currency })}
                showName
              />
            )}
          </InlineField>
        </div>

        <div className="mt-5 grid gap-4">
          {!isSynced && (
            <AutosaveText
              label="Name"
              value={account.name}
              onSave={(name) => name && save({ name: name.slice(0, 100) })}
            />
          )}
          <AutosaveText
            label="Note"
            multiline
            placeholder="Add a note"
            value={account.notes}
            onSave={(notes) => save({ notes })}
          />
          <div>
            <p className="text-muted-foreground mb-1.5 text-xs font-medium">Files</p>
            <FileUploader
              maxFileCount={10}
              accept={{ "application/pdf": [], "image/*": [] }}
              onUpload={files.uploadFile}
              disabled={files.isUploading}
              documents={files.documents}
              isLoadingDocuments={files.isLoadingDocuments}
              onRemoveExisting={async (id) => {
                await files.deleteFile(id);
              }}
              getFileUrl={files.getFileUrl}
            />
          </div>
        </div>
      </div>

      <div className="text-muted-foreground flex h-14 shrink-0 items-center justify-between border-t px-6 text-xs">
        <span aria-live="polite">
          {isPending ? "Saving…" : isSuccess ? "Saved" : "Changes save as you go"}
        </span>
        {!isSynced && (
          <Button
            variant="ghost"
            size="sm"
            className="hover:text-destructive -mr-2"
            onClick={() => askToDelete(account, onClose)}
          >
            <Trash2 />
            Delete
          </Button>
        )}
      </div>
    </>
  );
}
