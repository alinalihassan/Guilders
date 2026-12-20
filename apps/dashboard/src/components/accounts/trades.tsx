import type { Account, Trade } from "@guilders/api/types";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, X } from "lucide-react";
import { useState } from "react";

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { parseAmount, parseQuantity } from "@/lib/csv";
import { formatDay, formatMonth, today } from "@/lib/date-range";
import { currencyDigits, formatUnits } from "@/lib/money";
import {
  useAddTrade,
  usePerformance,
  useRemoveTrade,
  useTrades,
} from "@/lib/queries/useInvestments";
import { cn } from "@/lib/utils";

import { AccountIcon } from "./account-icon";

const SHOWN_AT_FIRST = 10;
const STEP = 25;
const ALL = "all";

export function isInvestment(account: Account): boolean {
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

export function TradesPanel({
  account,
  selected,
  onSelect,
}: {
  account: Account;
  /** Only the trades of this symbol, or all of them. */
  selected: string | null;
  onSelect: (symbol: string | null) => void;
}) {
  const shown = isInvestment(account);
  const { data: trades } = useTrades(account.id, shown);
  // What was sold completely comes above this, so wait for it instead of moving down later.
  const { isLoading: isWaiting } = usePerformance(account.id, shown);
  const { mutate: remove } = useRemoveTrade();
  const [limit, setLimit] = useState(SHOWN_AT_FIRST);
  const canAdd = canTrade(account);
  if (!shown || !trades || isWaiting || (!trades.length && !canAdd)) return null;

  const isPortfolio = account.subtype === "brokerage";
  const names = new Map(trades.map((trade) => [trade.symbol, trade.name]));
  const matching = selected ? trades.filter((trade) => trade.symbol === selected) : trades;
  const months = Map.groupBy(matching.slice(0, limit), (trade) => dayOf(trade).slice(0, 7));
  const left = matching.length - limit;

  return (
    <Panel
      title="Bought and sold"
      action={
        canAdd ? (
          <AddTrade account={account} />
        ) : (
          isPortfolio &&
          names.size > 1 && (
            <Select
              value={selected ?? ALL}
              onValueChange={(value) => {
                setLimit(SHOWN_AT_FIRST);
                onSelect(value === ALL ? null : value);
              }}
            >
              <SelectTrigger className="h-9 w-52 max-sm:w-40" aria-label="Show trades of">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value={ALL}>Everything</SelectItem>
                {[...names]
                  .toSorted(([, a], [, b]) => a.localeCompare(b))
                  .map(([symbol, name]) => (
                    <SelectItem key={symbol} value={symbol}>
                      {name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          )
        )
      }
    >
      {trades.length ? (
        <div className="-my-1 grid grid-cols-1 gap-4">
          {[...months].map(([month, items]) => (
            <section key={month}>
              <h3 className="text-muted-foreground border-b pb-1.5 text-xs font-medium">
                {formatMonth(month)}
              </h3>
              <ul className="pt-1">
                {items.map((trade) => (
                  <TradeRow
                    key={trade.id}
                    trade={trade}
                    showsName={isPortfolio}
                    onRemove={trade.provider_trade_id ? undefined : () => remove(trade.id)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground text-sm text-pretty">
          Add when you bought or sold, and you'll see what it really earned, per year too.
        </p>
      )}
      {left > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground mt-2 -ml-3"
          onClick={() => setLimit(limit + STEP)}
        >
          Show {Math.min(left, STEP)} more of {matching.length.toLocaleString()}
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
  const isBuy = units > 0;
  const verb = isBuy ? "Bought" : "Sold";
  const count = formatUnits(Math.abs(units));
  const price = <Money value={amount / Math.abs(units)} currency={trade.currency} />;
  return (
    <li className="group flex items-center gap-3 py-2 text-sm">
      {showsName ? (
        <span className="relative shrink-0">
          <AccountIcon account={{ ...trade, subtype: "stock" }} className="size-9" />
          <SideBadge
            isBuy={isBuy}
            className="ring-card absolute -right-1 -bottom-1 size-4 ring-2"
          />
        </span>
      ) : (
        <SideBadge isBuy={isBuy} className="size-9" />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">
          {showsName ? trade.name : `${verb} ${count}`}
        </span>
        <span className="text-muted-foreground block truncate text-xs">
          {showsName ? (
            <>
              {formatDay(dayOf(trade))}, {verb.toLowerCase()} {count} at {price}
            </>
          ) : (
            <>
              {formatDay(dayOf(trade))}, {price} each
            </>
          )}
        </span>
      </span>
      <span className="text-right">
        <Money value={amount} currency={trade.currency} className="block font-medium" />
        {gain != null && (
          <span className="text-muted-foreground block text-xs">
            <Money value={Math.abs(gain)} currency={trade.currency} />{" "}
            <span className={gain > 0 ? "text-positive" : undefined}>
              {gain < 0 ? "lost" : "earned"}
            </span>
          </span>
        )}
      </span>
      {onRemove && (
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground -mr-2 size-8 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
          aria-label={`Remove: ${verb.toLowerCase()} ${count} on ${formatDay(dayOf(trade))}`}
          onClick={onRemove}
        >
          <X />
        </Button>
      )}
    </li>
  );
}

/** The word next to it says the same, so this is only for a quick look. */
function SideBadge({ isBuy, className }: { isBuy: boolean; className: string }) {
  const Icon = isBuy ? ArrowDownLeft : ArrowUpRight;
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full",
        isBuy ? "bg-primary text-primary-foreground" : "bg-foreground text-background",
        className,
      )}
    >
      <Icon className="size-[62%]" strokeWidth={2.5} />
    </span>
  );
}

function dayOf(trade: Trade): string {
  return String(trade.traded_at).slice(0, 10);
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
        <Button type="submit" pending={isPending}>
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
