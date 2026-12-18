import type { ListedTransaction } from "@guilders/api/types";
import { describe, expect, it } from "vitest";

import { detectColumns, parseCsv, readStatement } from "./csv";
import { toCsv } from "./csv-export";

const transaction = (change: Partial<ListedTransaction>) =>
  ({
    timestamp: "2026-12-01T12:00:00.000Z",
    description: "Lunch",
    amount: "-12.5000",
    currency: "EUR",
    merchant: null,
    category_id: null,
    account_id: 1,
    kind: "standard",
    tags: [],
    notes: "",
    ...change,
  }) as unknown as ListedTransaction;
const names = { account: () => "Everyday", category: () => undefined };

describe("toCsv", () => {
  const csv = toCsv(
    [
      transaction({ description: 'Café "Zon", Utrecht', notes: "two\nlines" }),
      transaction({ description: "=HYPERLINK(1)", amount: "1234.5600", kind: "refund" }),
    ],
    names,
  );

  it("quotes what needs it and never writes a formula", () => {
    expect(csv).toContain('"Café ""Zon"", Utrecht"');
    expect(csv).toContain(",'=HYPERLINK(1),1234.56,");
    expect(csv).toContain(",-12.50,EUR,");
  });

  it("can be imported again", () => {
    const table = parseCsv(`\uFEFF${csv}`);
    expect(readStatement(table, detectColumns(table)).rows).toEqual([
      { date: "2026-12-01", amount: -12.5, description: 'Café "Zon", Utrecht' },
      { date: "2026-12-01", amount: 1234.56, description: "'=HYPERLINK(1)" },
    ]);
  });
});
