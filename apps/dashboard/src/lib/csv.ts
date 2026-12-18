/** Reads bank statements. Every bank exports a different CSV, so the layout is worked out here. */

export type CsvTable = { headers: string[]; rows: string[][] };

export type ColumnMapping = {
  date: number | null;
  description: number | null;
  /** A single signed amount, or… */
  amount: number | null;
  /** …separate columns for money out and money in. */
  debit: number | null;
  credit: number | null;
  /** A column that says whether the amount went out ("Af", "Debit", "D"). */
  direction: number | null;
};

export type DateOrder = "ymd" | "dmy" | "mdy";
export type ParsedRow = { date: string; amount: number; description: string };
export type ParsedStatement = {
  rows: ParsedRow[];
  skipped: { line: number; reason: string }[];
};

export function parseCsv(text: string): CsvTable {
  const source = text.replace(/^\uFEFF/, "");
  const lines = split(source, detectDelimiter(source)).filter((row) =>
    row.some((cell) => cell.trim() !== ""),
  );
  if (!lines.length) return { headers: [], rows: [] };

  // Some banks put the account holder and period above the real table.
  const width = mostCommonWidth(lines);
  const start = Math.max(
    0,
    lines.findIndex((row) => row.length === width),
  );
  const first = lines[start]!.map((cell) => cell.trim());
  const hasHeader = !first.some((cell) => parseDate(cell) != null);
  const body = lines.slice(hasHeader ? start + 1 : start);
  return {
    headers: hasHeader
      ? first.map((cell, index) => cell || `Column ${index + 1}`)
      : first.map((_, index) => `Column ${index + 1}`),
    rows: body.map((row) => first.map((_, index) => (row[index] ?? "").trim())),
  };
}

function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 20);
  let best = ",";
  let bestScore = 0;
  for (const delimiter of [",", ";", "\t", "|"]) {
    const counts = sample
      .filter((line) => line.trim())
      .map((line) => split(line, delimiter)[0]?.length ?? 1);
    const columns = Math.max(...counts);
    if (columns < 2) continue;
    // The right delimiter gives the same number of columns on nearly every line.
    const steady = counts.filter((count) => count === columns).length / counts.length;
    const score = steady * Math.min(columns, 12);
    if (score > bestScore) {
      best = delimiter;
      bestScore = score;
    }
  }
  return best;
}

function split(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (char === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length) rows.push([...row, cell]);
  return rows;
}

function mostCommonWidth(rows: string[][]): number {
  const counts = new Map<number, number>();
  for (const row of rows) counts.set(row.length, (counts.get(row.length) ?? 0) + 1);
  return [...counts].toSorted((a, b) => b[1] - a[1] || b[0] - a[0])[0]![0];
}

const HEADER_NAMES: Record<keyof ColumnMapping, RegExp[]> = {
  date: [
    /^(transaction|booking|posting|completed|value)?\s*date$/i,
    /^(datum|boekdatum|buchungstag|transactiedatum|transactiondate|data|fecha|date op[ée]ration)$/i,
    /date|datum|buchung/i,
  ],
  amount: [/^(amount|bedrag|betrag|montant|importe|suma|valoare)\b/i, /amount|bedrag|betrag/i],
  debit: [/^(debit|withdrawals?|money out|paid out|out|uitgaand|soll|d[ée]bit)\b/i],
  credit: [/^(credit|deposits?|money in|paid in|in|inkomend|haben|cr[ée]dit)\b/i],
  direction: [/^(af ?bij|debit\/credit|credit\/debit|dr\/cr|d\/c|type of amount)$/i],
  description: [
    /^(description|omschrijving|naam \/ omschrijving|verwendungszweck|details|narrative|memo|libell[ée]|descriere|concepto)$/i,
    /^(payee|counterparty|merchant|name|naam|beg[üu]nstigter)/i,
    /descri|omschrijving|details|payee|naam/i,
  ],
};

export function detectColumns(table: CsvTable): ColumnMapping {
  const mapping: ColumnMapping = {
    date: null,
    description: null,
    amount: null,
    debit: null,
    credit: null,
    direction: null,
  };
  const taken = new Set<number>();
  const take = (field: keyof ColumnMapping, index: number) => {
    if (index < 0) return;
    mapping[field] = index;
    taken.add(index);
  };
  const order = ["direction", "date", "debit", "credit", "amount", "description"] as const;
  for (const field of order) {
    for (const pattern of HEADER_NAMES[field]) {
      if (mapping[field] != null) break;
      take(
        field,
        table.headers.findIndex((header, i) => !taken.has(i) && pattern.test(header.trim())),
      );
    }
  }
  // Half of a debit/credit pair is something else, such as a card type.
  if (mapping.debit == null || mapping.credit == null) {
    mapping.debit = null;
    mapping.credit = null;
  } else mapping.amount = null;

  // Nothing useful in the headers: look at what the columns hold.
  const sample = table.rows.slice(0, 25);
  const share = (index: number, test: (cell: string) => boolean) => {
    const cells = sample.map((row) => row[index] ?? "").filter(Boolean);
    return cells.length ? cells.filter(test).length / cells.length : 0;
  };
  const columns = table.headers.map((_, index) => index).filter((index) => !taken.has(index));
  if (mapping.date == null) {
    take("date", columns.find((index) => share(index, (c) => parseDate(c) != null) > 0.9) ?? -1);
  }
  if (mapping.amount == null && mapping.debit == null) {
    const numeric = columns.filter(
      (index) => !taken.has(index) && share(index, (cell) => parseAmount(cell) != null) > 0.9,
    );
    // A real amount column has decimals or negatives; an account number doesn't.
    take(
      "amount",
      numeric.find((index) => share(index, (cell) => /[-(]|[.,]\d{2}\D*$/.test(cell)) > 0.3) ??
        numeric[0] ??
        -1,
    );
  }
  if (mapping.description == null) {
    const longest = columns
      .filter((index) => !taken.has(index))
      .map((index) => ({
        index,
        length: sample.reduce((sum, row) => sum + (row[index] ?? "").length, 0),
      }))
      .toSorted((a, b) => b.length - a.length)[0];
    take("description", longest?.index ?? -1);
  }
  return mapping;
}

const MONTHS = [
  /^(jan|ian)/i,
  /^feb/i,
  /^(mar|maa|mrt|mär)/i,
  /^(apr|avr)/i,
  /^(may|mei|mai)/i,
  /^(jun|iun|juin)/i,
  /^(jul|iul|juil)/i,
  /^(aug|aoû|aou)/i,
  /^sep/i,
  /^(oct|okt)/i,
  /^(nov|noi)/i,
  /^(dec|dez|déc)/i,
];

export function parseDate(value: string, order: DateOrder = "dmy"): string | null {
  const text = value.trim();
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(text);
  if (match) return day(match[1]!, match[2]!, match[3]!);
  match = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (match) return day(match[1]!, match[2]!, match[3]!);
  match = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?:[T ,].*)?$/.exec(text);
  if (match) {
    const [, first, second, year] = match as unknown as [string, string, string, string];
    return order === "mdy" ? day(year, first, second) : day(year, second, first);
  }
  match =
    /^(\d{1,2})[-/. ]+(\p{L}{3,})\.?[-/., ]+(\d{4}|\d{2})\b/u.exec(text) ??
    /^(\p{L}{3,})\.? +(\d{1,2}),? +(\d{4})\b/u.exec(text);
  if (match) {
    const [name, number] = /^\d/.test(match[1]!) ? [match[2]!, match[1]!] : [match[1]!, match[2]!];
    const month = MONTHS.findIndex((pattern) => pattern.test(name));
    return month < 0 ? null : day(match[3]!, String(month + 1), number);
  }
  return null;
}

function day(year: string, month: string, date: string): string | null {
  const fullYear = year.length === 2 ? 2000 + Number(year) : Number(year);
  const result = new Date(Date.UTC(fullYear, Number(month) - 1, Number(date)));
  if (result.getUTCMonth() !== Number(month) - 1 || result.getUTCDate() !== Number(date)) {
    return null;
  }
  if (fullYear < 1970 || fullYear > 2100) return null;
  return result.toISOString().slice(0, 10);
}

/** 03/04 could be either way round. One date past the 12th settles it. */
export function detectDateOrder(values: string[]): DateOrder {
  for (const value of values) {
    if (/^\d{4}/.test(value)) return "ymd";
    const match = /^(\d{1,2})[-/. ](\d{1,2})[-/. ]/.exec(value.trim());
    if (!match) continue;
    if (Number(match[1]) > 12) return "dmy";
    if (Number(match[2]) > 12) return "mdy";
  }
  return "dmy";
}

export type DecimalMark = "," | ".";

/**
 * Reads an amount of money as people and banks write it. With a single separator and exactly three
 * digits after it, "1.234" and "1,234" are both a thousand, unless the currency has three `digits`
 * after the mark. Give the mark itself when it is known.
 */
export function parseAmount(
  value: string,
  { decimal, digits = 2 }: { decimal?: DecimalMark; digits?: number } = {},
): number | null {
  let text = value.trim().replace(/[\u2212\u2013]/g, "-");
  if (!/\d/.test(text)) return null;
  const negative = /^\(.*\)$/.test(text) || /^[^\d]*-/.test(text) || /-\s*$/.test(text);
  text = text.replace(/\p{Sc}|\b[A-Za-z]{3}\b|[\s'()+-]/gu, "");
  if (!/^[\d.,]+$/.test(text)) return null;
  const mark = decimal ?? decimalMark(text, digits);
  text = [...text].filter((char) => /\d/.test(char) || char === mark).join("");
  const amount = Number(text.replace(",", "."));
  return Number.isFinite(amount) ? (negative ? -amount : amount) : null;
}

/** How many of something. Nobody groups these, so any single separator is a decimal one. */
export function parseQuantity(value: string): number | null {
  return parseAmount(value, { digits: 3 });
}

/** What separates the cents, if this number tells. "1.234" doesn't, except where cents are three. */
function decimalMark(text: string, digits: number): DecimalMark | null {
  const marks = text.match(/[.,]/g) ?? [];
  const last = marks.at(-1) as DecimalMark | undefined;
  if (!last) return null;
  if (marks.some((mark) => mark !== last)) return last;
  if (marks.length > 1) return null;
  return digits === 3 || !/^[1-9]\d{0,2}[.,]\d{3}$/.test(text) ? last : null;
}

/** A whole column tells more than one cell: next to "12,50", "1.200" is a thousand. */
function columnMark(
  table: CsvTable,
  columns: (number | null)[],
  digits: number,
): DecimalMark | undefined {
  for (const row of table.rows) {
    for (const column of columns) {
      const mark = decimalMark(
        (column == null ? "" : (row[column] ?? "")).replace(/[^\d.,]/g, ""),
        digits,
      );
      if (mark) return mark;
    }
  }
  return undefined;
}

/** The currency a statement says it is in, from a currency column or a heading like "Bedrag (EUR)". */
export function statementCurrency(table: CsvTable, mapping: ColumnMapping): string | null {
  const column = table.headers.findIndex((header) =>
    /^(currency|valuta|munt(soort)?|w[äa]hrung|devise|moneda|mutationcurrency)$/i.test(header),
  );
  if (column >= 0) {
    const counts = new Map<string, number>();
    for (const row of table.rows) {
      const code = (row[column] ?? "").toUpperCase();
      if (/^[A-Z]{3}$/.test(code)) counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    const [top] = [...counts].toSorted((x, y) => y[1] - x[1]);
    if (top) return top[0];
  }
  const header = table.headers[mapping.amount ?? mapping.debit ?? -1] ?? "";
  return /[([]([A-Z]{3})[)\]]/.exec(header)?.[1] ?? null;
}

const MONEY_OUT = /^(af|d|dr|debit|debet|out|uit|soll|-)$/i;
const NOT_SETTLED = /^(reverted|declined|failed|cancelled|canceled|pending)$/i;

export function readStatement(
  table: CsvTable,
  mapping: ColumnMapping,
  { flipSigns = false, digits = 2 }: { flipSigns?: boolean; digits?: number } = {},
): ParsedStatement {
  const cell = (row: string[], index: number | null) => (index == null ? "" : (row[index] ?? ""));
  const order = detectDateOrder(table.rows.map((row) => cell(row, mapping.date)));
  const decimal = columnMark(table, [mapping.amount, mapping.debit, mapping.credit], digits);
  const readAmount = (text: string) => parseAmount(text, { decimal, digits });
  const scale = 10 ** digits;
  const status = table.headers.findIndex((header) => /^(state|status)$/i.test(header));
  const rows: ParsedRow[] = [];
  const skipped: ParsedStatement["skipped"] = [];

  table.rows.forEach((row, index) => {
    const skip = (reason: string) => skipped.push({ line: index + 1, reason });
    if (status >= 0 && NOT_SETTLED.test(row[status] ?? "")) return skip("Not completed");
    const date = parseDate(cell(row, mapping.date), order);
    if (!date) return skip("No readable date");

    let amount: number | null;
    if (mapping.debit != null && mapping.credit != null) {
      const out = readAmount(cell(row, mapping.debit));
      const back = readAmount(cell(row, mapping.credit));
      amount = out == null && back == null ? null : Math.abs(back ?? 0) - Math.abs(out ?? 0);
    } else {
      amount = readAmount(cell(row, mapping.amount));
      if (amount != null && mapping.direction != null) {
        const isOut = MONEY_OUT.test(cell(row, mapping.direction));
        amount = isOut ? -Math.abs(amount) : Math.abs(amount);
      }
    }
    if (amount == null) return skip("No readable amount");
    if (amount === 0) return skip("Amount is zero");
    if (flipSigns) amount = -amount;

    rows.push({
      date,
      amount: Math.round(amount * scale) / scale,
      description:
        cell(row, mapping.description).replace(/\s+/g, " ").slice(0, 1000) || "No description",
    });
  });
  return { rows, skipped };
}
