import type { ListedTransaction } from "@guilders/api/types";

type Names = {
  account: (id: number) => string | undefined;
  category: (id: number | null) => string | undefined;
};

const TYPES = { standard: "", transfer: "Transfer", refund: "Money back" } as const;

/** Two decimals like money, or four. Three would look like thousands to whatever reads it. */
const decimals = (amount: string) => Number(amount).toFixed(4).replace(/00$/, "");

function cell(text: string): string {
  // A spreadsheet runs text that starts like this as a formula, and bank text is written by others.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Transactions as a spreadsheet, with names instead of ids. The importer can read it back. */
export function toCsv(transactions: ListedTransaction[], names: Names): string {
  const header = [
    "Date",
    "Description",
    "Amount",
    "Currency",
    "Merchant",
    "Category",
    "Account",
    "Type",
    "Tags",
    "Note",
  ];
  const rows = transactions.map((item) => [
    String(item.timestamp).slice(0, 10),
    cell(item.description),
    decimals(item.amount),
    item.currency,
    cell(item.merchant?.name ?? ""),
    cell(names.category(item.category_id) ?? ""),
    cell(names.account(item.account_id) ?? ""),
    TYPES[item.kind],
    cell(item.tags.map((tag) => tag.name).join(", ")),
    cell(item.notes ?? ""),
  ]);
  return [header, ...rows].map((row) => row.join(",")).join("\r\n");
}

export function saveFile(name: string, text: string) {
  // Excel only reads accents right when the file starts with this mark.
  const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
