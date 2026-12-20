import { FileUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Money } from "@/components/common/money";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { rpcErrorMessage } from "@/lib/api";
import {
  type ColumnMapping,
  type CsvTable,
  detectColumns,
  parseCsv,
  readStatement,
  statementCurrency,
} from "@/lib/csv";
import { formatDay } from "@/lib/date-range";
import { currencyDigits } from "@/lib/money";
import { useImportTransactions } from "@/lib/queries/useTransactions";
import { cn, plural } from "@/lib/utils";

const MAX_BYTES = 10 * 1024 * 1024;
/** The most rows the API takes in one request. */
const BATCH = 5000;
const NONE = "none";

type Statement = { name: string; table: CsvTable };

export type ImportResult = {
  imported: number;
  skipped: number;
  /** The new transactions, and whether they moved the balance, for taking it all back. */
  ids: number[];
  changedBalance: boolean;
};

/** Pick a CSV, check how it was read, then add it to an account. */
export function StatementImport({
  accountId,
  currency,
  file,
  onDone,
  onUseCurrency,
  isChangingCurrency = false,
  children,
}: {
  accountId: number | undefined;
  currency: string;
  /** Read right away. */
  file?: File;
  onDone: (result: ImportResult) => void;
  /** Changes the currency of the account. Only for one that is still empty. */
  onUseCurrency?: (currency: string) => void;
  isChangingCurrency?: boolean;
  /** Shown above the file, such as an account picker. */
  children?: React.ReactNode;
}) {
  const [statement, setStatement] = useState<Statement | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [flipSigns, setFlipSigns] = useState(false);
  const [updateBalance, setUpdateBalance] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const { mutateAsync: importRows, isPending } = useImportTransactions();

  const openFile = async (picked: File | undefined) => {
    setError(null);
    if (!picked) return;
    if (picked.size > MAX_BYTES) return setError("That file is over 10 MB. Try a shorter period.");
    if (/\.(xlsx?|pdf|ofx|qif|zip)$/i.test(picked.name)) {
      return setError("That isn't a CSV file. Most banks offer CSV next to PDF and Excel.");
    }
    const bytes = await picked.arrayBuffer();
    let text = new TextDecoder("utf-8").decode(bytes);
    // Older bank exports aren't UTF-8 and would lose their accents.
    if (text.includes("\uFFFD")) text = new TextDecoder("windows-1252").decode(bytes);
    const table = parseCsv(text);
    if (!table.rows.length) return setError("We couldn't find any rows in that file.");
    setStatement({ name: picked.name, table });
    setMapping(detectColumns(table));
    setFlipSigns(false);
  };

  const openFirst = useRef(() => openFile(file));
  useEffect(() => void openFirst.current(), []);

  if (!statement || !mapping) {
    return (
      <div className="grid gap-4">
        {children}
        <label
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void openFile(event.dataTransfer.files[0]);
          }}
          className={cn(
            "focus-within:ring-ring flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed px-6 py-12 text-center transition-colors focus-within:ring-2 hover:bg-muted/60",
            dragging && "border-primary bg-primary/5",
          )}
        >
          <FileUp className="text-muted-foreground mb-2 size-6" strokeWidth={1.75} />
          <span className="font-medium">Choose a CSV file, or drop one here</span>
          <span className="text-muted-foreground text-sm">
            Download it from your bank's website. Your file is read on this device.
          </span>
          <input
            type="file"
            accept=".csv,.tsv,.txt,text/csv"
            className="sr-only"
            onChange={(event) => {
              void openFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
      </div>
    );
  }

  const { table } = statement;
  const fileCurrency = statementCurrency(table, mapping);
  const { rows, skipped } = readStatement(table, mapping, {
    flipSigns,
    digits: currencyDigits(fileCurrency ?? currency),
  });
  const dates = rows.map((row) => row.date).toSorted();
  const moneyOut = rows.reduce((sum, row) => sum + Math.min(row.amount, 0), 0);
  const moneyIn = rows.reduce((sum, row) => sum + Math.max(row.amount, 0), 0);
  const split = mapping.debit != null && mapping.credit != null;

  const submit = async () => {
    if (!accountId || !rows.length) return;
    setError(null);
    const total: ImportResult = {
      imported: 0,
      skipped: 0,
      ids: [],
      changedBalance: updateBalance,
    };
    try {
      for (let i = 0; i < rows.length; i += BATCH) {
        const result = await importRows({
          account_id: accountId,
          update_balance: updateBalance,
          rows: rows.slice(i, i + BATCH),
        });
        total.imported += result.imported;
        total.ids.push(...result.ids);
        total.skipped += result.skipped;
      }
      onDone(total);
    } catch (cause) {
      setError(
        `The import stopped: ${rpcErrorMessage(cause)}. Try again; rows that were already added won't be added twice.`,
      );
    }
  };

  return (
    <div className="grid min-w-0 gap-5">
      {children}
      <div className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm">
        <span className="min-w-0 flex-1 truncate font-medium">{statement.name}</span>
        <Button variant="ghost" size="sm" onClick={() => setStatement(null)}>
          Choose another
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <ColumnSelect
          label="Date"
          table={table}
          value={mapping.date}
          onChange={(date) => setMapping({ ...mapping, date })}
        />
        <ColumnSelect
          label="Description"
          table={table}
          value={mapping.description}
          onChange={(description) => setMapping({ ...mapping, description })}
        />
        {split ? (
          <div className="grid content-start gap-1.5">
            <Label>Amount</Label>
            <p className="text-muted-foreground flex min-h-10 items-center text-sm">
              {table.headers[mapping.debit!]} and {table.headers[mapping.credit!]}
            </p>
          </div>
        ) : (
          <ColumnSelect
            label="Amount"
            table={table}
            value={mapping.amount}
            onChange={(amount) => setMapping({ ...mapping, amount })}
          />
        )}
      </div>

      {rows.length > 0 ? (
        <div className="overflow-hidden rounded-lg border">
          <table className="w-full table-fixed text-sm">
            <tbody className="divide-y">
              {rows.slice(0, 5).map((row, index) => (
                <tr key={index}>
                  <td className="text-muted-foreground w-28 py-2 pl-3 whitespace-nowrap">
                    {formatDay(row.date)}
                  </td>
                  <td className="truncate py-2 pr-2">{row.description}</td>
                  <td className="w-28 py-2 pr-3 text-right">
                    <Money value={row.amount} currency={currency} signed />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-muted-foreground bg-muted/60 border-t px-3 py-2 text-xs">
            {plural(rows.length, "transaction")}{" "}
            {dates[0] === dates.at(-1)
              ? `on ${formatDay(dates[0]!, { year: true })}`
              : `from ${formatDay(dates[0]!, { year: true })} to ${formatDay(dates.at(-1)!, { year: true })}`}
            : <Money value={moneyOut} currency={currency} /> out and{" "}
            <Money value={moneyIn} currency={currency} /> in.
            {skipped.length > 0 &&
              ` ${plural(skipped.length, "row")} left out (${[...new Set(skipped.map((item) => item.reason.toLowerCase()))].join(", ")}).`}
          </p>
        </div>
      ) : (
        <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
          None of the rows could be read this way. Check that the date and amount columns above are
          the right ones.
        </p>
      )}

      <div className="grid gap-3 text-sm">
        <label className="flex cursor-pointer items-start gap-2.5">
          <Checkbox
            checked={flipSigns}
            onCheckedChange={(checked) => setFlipSigns(checked === true)}
            className="mt-0.5"
          />
          <span>
            Swap money in and money out
            <span className="text-muted-foreground block text-xs">
              For credit card statements that list purchases as positive.
            </span>
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-2.5">
          <Checkbox
            checked={updateBalance}
            onCheckedChange={(checked) => setUpdateBalance(checked === true)}
            className="mt-0.5"
          />
          <span>
            Change the account balance by these amounts
            <span className="text-muted-foreground block text-xs">
              Leave this off if the balance is already up to date.
            </span>
          </span>
        </label>
      </div>

      {accountId && fileCurrency && fileCurrency !== currency && (
        <div role="alert" className="text-attention text-sm">
          This statement is in {fileCurrency}, but the account is in {currency}. The amounts won't
          be converted{onUseCurrency ? "." : `, so use an account in ${fileCurrency} instead.`}
          {onUseCurrency && (
            <Button
              variant="outline"
              size="sm"
              className="mt-2 flex"
              disabled={isPending}
              pending={isChangingCurrency}
              onClick={() => onUseCurrency(fileCurrency)}
            >
              Change the account to {fileCurrency}
            </Button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <Button
        onClick={submit}
        disabled={!accountId || !rows.length || isChangingCurrency}
        pending={isPending}
      >
        {isPending
          ? "Importing…"
          : !accountId
            ? "Choose an account first"
            : `Import ${plural(rows.length, "transaction")}`}
      </Button>
    </div>
  );
}

function ColumnSelect({
  label,
  table,
  value,
  onChange,
}: {
  label: string;
  table: CsvTable;
  value: number | null;
  onChange: (index: number | null) => void;
}) {
  const id = `column-${label.toLowerCase()}`;
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value == null ? NONE : String(value)}
        onValueChange={(next) => onChange(next === NONE ? null : Number(next))}
      >
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>Not in this file</SelectItem>
          {table.headers.map((header, index) => (
            <SelectItem key={index} value={String(index)}>
              {header}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
