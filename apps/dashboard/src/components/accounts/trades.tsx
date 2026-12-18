import type { Account, Performance, Trade } from "@guilders/api/types";
import { ArrowLeftRight, X } from "lucide-react";
import { type ReactNode, useState } from "react";

import { DayField } from "@/components/common/day-field";
import { Money } from "@/components/common/money";
import { Panel } from "@/components/common/panel";
import { Segmented } from "@/components/common/segmented";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input, inputTriggerStyles } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseAmount, parseQuantity } from "@/lib/csv";
import { formatDay, today } from "@/lib/date-range";
import { currencyDigits, formatPercent, formatUnits } from "@/lib/money";
import {
  useAddTrade,
  usePerformance,
  useRemoveTrade,
  useTrades,
} from "@/lib/queries/useInvestments";
import { cn } from "@/lib/utils";

const SHOWN_AT_FIRST = 6;

function isInvestment(account: Account): boolean {
  return (
    account.subtype === "brokerage" ||
    ((account.subtype === "stock" || account.subtype === "crypto") && !!account.ticker)
  );
}

/** Trades of a wallet or a connected account come in by themselves. */
function canTrade(account: Account): boolean {
  return (
    account.subtype !== "brokerage" &&
    account.institution_connection_id == null &&
    !account.provider_account_id?.startsWith("wallet:")
  );
}

/** What it made so far, once there is more to say than the price going up or down. */
export function EarningsPanel({ account }: { account: Account }) {
  const { data } = usePerformance(account.id, isInvestment(account));
  if (!data || (!data.trades && !Number(data.dividends))) return null;
  const { currency } = data;
  const sold = data.positions.filter((item) => item.account_id == null);

  const parts: { label: string; value: ReactNode }[] = [
    { label: "Still invested", amount: data.unrealized_gain },
    { label: "From sales", amount: data.realized_gain },
    { label: "Dividends", amount: data.dividends },
  ]
    .filter((part) => Number(part.amount))
    .map(({ label, amount }) => ({
      label,
      value: <Money value={Number(amount)} currency={currency} signed />,
    }));
  if (data.annual_return != null) {
    parts.push({ label: "Per year", value: <YearlyReturn value={data.annual_return} /> });
  }

  return (
    <Panel title="Earned so far">
      <p className="text-2xl font-semibold tracking-tight">
        <Money value={Number(data.total_gain)} currency={currency} signed />
      </p>
      {parts.length > 1 && (
        <dl className="mt-4 grid grid-cols-2 gap-4 border-t pt-4 sm:flex sm:gap-10">
          {parts.map((part) => (
            <div key={part.label}>
              <dt className="text-muted-foreground text-xs">{part.label}</dt>
              <dd className="mt-0.5 font-medium tabular-nums">{part.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {(Number(data.fees) > 0 || sold.length > 0) && (
        <p className="text-muted-foreground mt-4 text-sm text-pretty">
          <Notes performance={data} sold={sold} />
        </p>
      )}
    </Panel>
  );
}

function YearlyReturn({ value }: { value: number }) {
  return (
    <span>
      {value < 0 ? "−" : "+"}
      {formatPercent(value)}
    </span>
  );
}

function Notes({
  performance,
  sold,
}: {
  performance: Performance;
  sold: Performance["positions"];
}) {
  const fees = Number(performance.fees);
  return (
    <>
      {sold.length > 0 && (
        <>
          Sold completely:{" "}
          {sold.map((item, index) => (
            <span key={item.symbol}>
              {index > 0 && ", "}
              {item.name} (
              <Money value={Number(item.realized_gain)} currency={performance.currency} signed />)
            </span>
          ))}
          .{" "}
        </>
      )}
      {fees > 0 && (
        <>
          Costs of <Money value={fees} currency={performance.currency} /> are already taken off.
        </>
      )}
    </>
  );
}

export function TradesPanel({ account }: { account: Account }) {
  const shown = isInvestment(account);
  const { data: trades } = useTrades(account.id, shown);
  const { mutate: remove } = useRemoveTrade();
  const [showsAll, setShowsAll] = useState(false);
  const canAdd = canTrade(account);
  if (!shown || !trades || (!trades.length && !canAdd)) return null;

  const isPortfolio = account.subtype === "brokerage";
  return (
    <Panel title="Bought and sold" action={canAdd && <AddTrade account={account} />}>
      {trades.length ? (
        <ul className="-my-1">
          {trades.slice(0, showsAll ? undefined : SHOWN_AT_FIRST).map((trade) => (
            <TradeRow
              key={trade.id}
              trade={trade}
              showsName={isPortfolio}
              onRemove={trade.provider_trade_id ? undefined : () => remove(trade.id)}
            />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm text-pretty">
          Add when you bought or sold, and you'll see what it really earned, per year too.
        </p>
      )}
      {!showsAll && trades.length > SHOWN_AT_FIRST && (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground mt-2 -ml-3"
          onClick={() => setShowsAll(true)}
        >
          Show all {trades.length.toLocaleString()}
        </Button>
      )}
    </Panel>
  );
}

function TradeRow({
  trade,
  showsName,
  onRemove,
}: {
  trade: Trade;
  showsName: boolean;
  onRemove?: () => void;
}) {
  const units = Number(trade.units);
  const amount = Number(trade.amount);
  const gain = trade.realized_gain == null ? null : Number(trade.realized_gain);
  const verb = units > 0 ? "Bought" : "Sold";
  return (
    <li className="group flex items-center gap-3 py-2 text-sm">
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">
          {verb} {formatUnits(Math.abs(units))}
          {showsName && ` ${trade.name}`}
        </span>
        <span className="text-muted-foreground block text-xs">
          {formatDay(String(trade.traded_at).slice(0, 10))} ·{" "}
          <Money value={amount / Math.abs(units)} currency={trade.currency} /> each
        </span>
      </span>
      <span className="text-right">
        <Money value={amount} currency={trade.currency} className="block font-medium" />
        {gain != null && (
          <span className="text-muted-foreground block text-xs">
            <Money value={gain} currency={trade.currency} signed /> earned
          </span>
        )}
      </span>
      {onRemove && (
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground -mr-2 size-8 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
          aria-label={`Remove: ${verb.toLowerCase()} ${formatUnits(Math.abs(units))} on ${formatDay(String(trade.traded_at).slice(0, 10))}`}
          onClick={onRemove}
        >
          <X />
        </Button>
      )}
    </li>
  );
}

function AddTrade({ account }: { account: Account }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <ArrowLeftRight />
          Buy or sell
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{account.name}</DialogTitle>
          <DialogDescription>
            This also changes how much you own and what you paid for it.
          </DialogDescription>
        </DialogHeader>
        <TradeForm account={account} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function TradeForm({ account, onDone }: { account: Account; onDone: () => void }) {
  const { mutate: add, isPending, error } = useAddTrade(account.id);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [units, setUnits] = useState("");
  const [amount, setAmount] = useState("");
  const [day, setDay] = useState(today);
  const [tried, setTried] = useState(false);
  const count = parseQuantity(units);
  const total = parseAmount(amount, { digits: currencyDigits(account.currency) });
  const hasCount = count != null && count > 0;
  const hasTotal = total != null && total >= 0;
  const owned = Number(account.units ?? 0);

  return (
    <form
      className="grid gap-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!hasCount || !hasTotal || isPending) return;
        add(
          {
            side,
            units: trimmed(count, 8),
            amount: trimmed(total, 4),
            traded_at: `${day}T12:00:00Z`,
          },
          { onSuccess: onDone },
        );
      }}
    >
      <Segmented
        label="Bought or sold"
        value={side}
        onChange={setSide}
        options={[
          { value: "buy", label: "Bought" },
          { value: "sell", label: "Sold" },
        ]}
      />
      <div className="grid grid-cols-2 gap-4">
        <div className="grid content-start gap-2">
          <Label htmlFor="trade-units">How many</Label>
          <Input
            id="trade-units"
            autoFocus
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            className="tabular-nums"
            value={units}
            onChange={(event) => setUnits(event.target.value)}
            aria-invalid={tried && !hasCount}
          />
          {side === "sell" && (
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground justify-self-start text-xs underline-offset-4 hover:underline"
              onClick={() => setUnits(String(owned))}
            >
              All {formatUnits(owned)}
            </button>
          )}
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor="trade-amount">
            {side === "buy" ? "Paid" : "Received"} in {account.currency}
          </Label>
          <Input
            id="trade-amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            className="tabular-nums"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            aria-invalid={tried && !hasTotal}
          />
          <p className="text-muted-foreground text-xs">In total, after costs</p>
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="trade-day">On</Label>
        <DayField
          id="trade-day"
          day={day}
          onChange={setDay}
          className={cn(inputTriggerStyles, "cursor-pointer")}
        />
      </div>
      {(error || (tried && (!hasCount || !hasTotal))) && (
        <p role="alert" className="text-destructive text-sm">
          {error?.message ?? "Fill in how many, and the amount."}
        </p>
      )}
      <DialogFooter>
        <Button type="submit" disabled={isPending}>
          {isPending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** "12.5", not "12.50000000", and never "1e-7". */
function trimmed(value: number, decimals: number): string {
  return value.toFixed(decimals).replace(/\.?0+$/, "");
}
