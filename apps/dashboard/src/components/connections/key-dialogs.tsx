import { type ReactNode, useState } from "react";
import { toast } from "sonner";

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
import { useConnectApiKey } from "@/lib/queries/useConnections";

import { SiteLink, Steps } from "./setup-steps";

type KeyDialogProps = { providerId: number; onClose: () => void };

export function Trading212Dialog(props: KeyDialogProps) {
  return (
    <KeyDialog
      {...props}
      name="Trading 212"
      description="Your shares, funds, cash and dividends, updated every day. Works with Invest and Stocks ISA accounts."
      secretLabel="API secret"
    >
      <Steps>
        <li>
          In the Trading 212 app, open <Strong>Settings</Strong>, then <Strong>API (Beta)</Strong>{" "}
          and make a new key.{" "}
          <SiteLink href="https://helpcentre.trading212.com/hc/en-us/articles/14584770928157-Trading-212-API-key">
            Show me how
          </SiteLink>
        </li>
        <li>
          Switch on <Strong>Account data</Strong>, <Strong>Portfolio</Strong> and everything under{" "}
          <Strong>History</Strong>. Leave orders off: Guilders only reads.
        </li>
        <li>Paste the key and its secret here. The secret is only shown once.</li>
      </Steps>
    </KeyDialog>
  );
}

export function LunchFlowDialog(props: KeyDialogProps) {
  return (
    <KeyDialog
      {...props}
      name="Lunch Flow"
      description="A separate paid service that links to banks in many countries."
    >
      <Steps>
        <li>
          Add an API destination under{" "}
          <SiteLink href="https://lunchflow.app/destinations">Lunch Flow destinations</SiteLink>.
        </li>
        <li>Paste its key here to bring those accounts in.</li>
      </Steps>
    </KeyDialog>
  );
}

function Strong({ children }: { children: ReactNode }) {
  return <strong className="text-foreground font-medium">{children}</strong>;
}

function KeyDialog({
  providerId,
  onClose,
  name,
  description,
  secretLabel,
  children,
}: KeyDialogProps & {
  name: string;
  description: string;
  /** For providers that split the key in two. */
  secretLabel?: string;
  children: ReactNode;
}) {
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const { mutate: connect, isPending, error, reset } = useConnectApiKey();
  const isComplete = !!apiKey.trim() && (!secretLabel || !!apiSecret.trim());

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Connect {name}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          className="grid grid-cols-1 gap-6 pt-2"
          onChange={() => error && reset()}
          onSubmit={(event) => {
            event.preventDefault();
            if (!isComplete || isPending) return;
            connect(
              {
                providerId,
                apiKey: apiKey.trim(),
                ...(secretLabel && { apiSecret: apiSecret.trim() }),
              },
              {
                onSuccess: ({ accounts }) => {
                  onClose();
                  toast.success(`${name} connected`, {
                    description: accounts
                      ? undefined
                      : "There are no accounts in it yet. They show up here once there are.",
                  });
                },
              },
            );
          }}
        >
          {children}
          <div className="grid gap-4">
            <KeyInput id="api-key" label="API key" value={apiKey} onChange={setApiKey} />
            {secretLabel && (
              <KeyInput
                id="api-secret"
                label={secretLabel}
                value={apiSecret}
                onChange={setApiSecret}
              />
            )}
            {error && (
              <p role="alert" className="text-destructive text-sm">
                {error.message}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!isComplete} pending={isPending}>
              {isPending ? "Connecting…" : "Connect"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function KeyInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="password"
        // Not a login: password managers shouldn't offer to fill or save it.
        autoComplete="off"
        data-1p-ignore
        data-lpignore="true"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
