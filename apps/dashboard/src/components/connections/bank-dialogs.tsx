import type { Institution } from "@guilders/api/types";
import { FileKey2, Loader2 } from "lucide-react";
import { useState } from "react";
import { useDropzone } from "react-dropzone";

import { AccountIcon } from "@/components/accounts/account-icon";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { countryCodeToFlag } from "@/lib/country-flag";
import {
  useBanks,
  useConnectApiKey,
  useConnectBank,
  useEnableBankingSetup,
} from "@/lib/queries/useConnections";
import { useCountries } from "@/lib/queries/useCountries";
import { useUser } from "@/lib/queries/useUser";
import { cn } from "@/lib/utils";

import { CopyRow, SiteLink, Steps } from "./setup-steps";

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const CONTROL_PANEL = "https://enablebanking.com/cp/applications";

/** Once per person: registering your own app at Enable Banking, and handing over its key. */
export function BankSetupDialog({
  providerId,
  onClose,
  onDone,
}: {
  providerId: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const { data: setup } = useEnableBankingSetup();
  const { data: user } = useUser();
  const { mutate: connect, isPending, error, reset } = useConnectApiKey();
  const [file, setFile] = useState<{ name: string; key: string } | null>(null);
  const [fileError, setFileError] = useState(false);
  const [applicationId, setApplicationId] = useState("");

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    multiple: false,
    onDrop: async ([dropped]) => {
      if (!dropped) return;
      reset();
      const key = dropped.size < 20_000 ? await dropped.text() : "";
      const isKey = key.includes("PRIVATE KEY");
      setFileError(!isKey);
      setFile(isKey ? { name: dropped.name, key } : null);
      // The browser names the file after the application.
      setApplicationId(dropped.name.match(UUID)?.[0] ?? "");
    },
  });
  const namedByBrowser = !!file && UUID.test(file.name);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Set up bank connections</DialogTitle>
          <DialogDescription>
            European banks are reached through Enable Banking. It's free for your own accounts, with
            an app you register in your own name. This takes about five minutes, once.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid grid-cols-1 gap-6 pt-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!file || !applicationId.trim() || isPending) return;
            connect(
              { providerId, apiKey: applicationId.trim(), apiSecret: file.key },
              { onSuccess: onDone },
            );
          }}
        >
          <Steps>
            <li>
              Sign in at <SiteLink href={CONTROL_PANEL}>Enable Banking</SiteLink> with your email
              and scroll to <Strong>Add a new application</Strong>. Choose{" "}
              <Strong>Production</Strong>, keep the key on being made in your browser, and fill in:
              <div className="mt-3 divide-y rounded-lg border">
                <CopyRow label="Name" value="Guilders" />
                {setup?.redirect_url && <CopyRow label="Redirect URL" value={setup.redirect_url} />}
                <CopyRow label="Description" value="My own finance overview" />
                {user?.email && <CopyRow label="Email" value={user.email} />}
                <CopyRow label="Privacy URL" value="https://guilders.app/privacy-policy" />
                <CopyRow label="Terms URL" value="https://guilders.app/terms-of-service" />
              </div>
              {setup && !setup.redirect_url && (
                <p className="text-destructive mt-3">
                  This server has no public address yet, so banks can't send you back to it. Set
                  BACKEND_URL first.
                </p>
              )}
            </li>
            <li>
              Choose <Strong>Register</Strong>. Your browser saves a file that ends in{" "}
              <Strong>.pem</Strong>.
            </li>
            <li>
              On the new app, choose <Strong>Activate by linking accounts</Strong> and link every
              account you want here. Others stay hidden, also from Guilders.
            </li>
            <li>
              Add the file. It is stored encrypted, and can only read your accounts.
              <div
                {...getRootProps({
                  className: cn(
                    "focus-visible:ring-ring hover:bg-muted/50 mt-3 flex cursor-pointer items-center gap-3 rounded-lg border border-dashed px-4 py-3 outline-none transition-colors focus-visible:ring-2",
                    isDragActive && "border-primary bg-primary/5",
                    file && "border-solid",
                  ),
                })}
              >
                <input {...getInputProps({ "aria-label": "Key file" })} />
                <FileKey2 className={cn("size-4 shrink-0", file && "text-positive")} />
                <span className={cn("min-w-0 truncate", file && "text-foreground")}>
                  {file?.name ?? "Drop the .pem file here or click to choose it"}
                </span>
              </div>
              {fileError && (
                <p role="alert" className="text-destructive mt-2">
                  That file has no private key in it. Look for one that ends in .pem in your
                  downloads.
                </p>
              )}
              {file && !namedByBrowser && (
                <div className="mt-4 grid gap-2">
                  <Label htmlFor="application-id" className="text-foreground">
                    Application ID
                  </Label>
                  <Input
                    id="application-id"
                    value={applicationId}
                    onChange={(event) => setApplicationId(event.target.value)}
                    placeholder="Shown on the app at Enable Banking"
                    autoComplete="off"
                    spellCheck={false}
                  />
                </div>
              )}
            </li>
          </Steps>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error.message}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!file || !applicationId.trim() || isPending}>
              {isPending ? "Checking…" : "Continue"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Strong({ children }: { children: string }) {
  return <strong className="text-foreground font-medium">{children}</strong>;
}

export function BankPickerDialog({
  providerId,
  onClose,
}: {
  providerId: number;
  onClose: () => void;
}) {
  const { data: user } = useUser();
  const { data: countries } = useCountries();
  const [chosen, setCountry] = useState<string>();
  const country = chosen ?? user?.country ?? "NL";
  const { data: banks, isPending, isError } = useBanks(providerId, country);
  const { mutate: connect, isPending: isLeaving, isSuccess, variables } = useConnectBank();
  const isBusy = isLeaving || isSuccess;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Choose your bank</DialogTitle>
          <DialogDescription>
            You approve access at the bank itself. Guilders can read your accounts, never move
            money.
          </DialogDescription>
        </DialogHeader>
        <Select value={country} onValueChange={setCountry}>
          <SelectTrigger aria-label="Country">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(countries ?? [])
              .toSorted((a, b) => a.name.localeCompare(b.name))
              .map((item) => (
                <SelectItem key={item.code} value={item.code}>
                  {countryCodeToFlag(item.code)} {item.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <Command className="focus-within:border-ring focus-within:ring-ring/30 h-auto rounded-xl border bg-transparent focus-within:ring-2">
          <CommandInput autoFocus placeholder="Find your bank" aria-label="Find your bank" />
          <CommandList className="h-72 max-h-none p-1.5">
            <CommandEmpty className="text-muted-foreground px-6 py-20 text-center text-sm">
              {isPending
                ? "Loading banks…"
                : isError
                  ? "The list of banks can't be loaded right now."
                  : banks.length
                    ? "No bank by that name in this country."
                    : "There are no banks for this country. Importing a file works everywhere."}
            </CommandEmpty>
            {banks?.map((bank: Institution) => (
              <CommandItem
                key={bank.id}
                value={`${bank.name} ${bank.id}`}
                disabled={isBusy}
                onSelect={() => connect({ providerId, institutionId: bank.id })}
                className="gap-3 py-2"
              >
                <AccountIcon
                  account={{ name: bank.name, image: bank.logo_url, subtype: "depository" }}
                />
                <span className="min-w-0 flex-1 truncate">{bank.name}</span>
                {isBusy && variables?.institutionId === bank.id && (
                  <Loader2 className="text-muted-foreground animate-spin" />
                )}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
        <p className="text-muted-foreground text-xs text-pretty">
          Only accounts you linked to your app at{" "}
          <SiteLink href={CONTROL_PANEL}>Enable Banking</SiteLink> come through.
        </p>
      </DialogContent>
    </Dialog>
  );
}
