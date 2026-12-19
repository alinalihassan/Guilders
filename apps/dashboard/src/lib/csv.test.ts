import { describe, expect, it } from "vitest";

import {
  detectColumns,
  parseAmount,
  parseCsv,
  parseDate,
  parseQuantity,
  readStatement,
  statementCurrency,
} from "./csv";

function read(text: string) {
  const table = parseCsv(text);
  return readStatement(table, detectColumns(table));
}

describe("readStatement", () => {
  it("reads thousands by what the rest of the column looks like", () => {
    const dutch = read(
      "Datum;Bedrag;Omschrijving\n01-12-2026;-1.200;Huur\n02-12-2026;-12,50;Lunch",
    );
    expect(dutch.rows.map((row) => row.amount)).toEqual([-1200, -12.5]);
    const exact = read("Date,Amount,Description\n2026-12-01,-1.200,Coin\n2026-12-02,-12.5,Lunch");
    expect(exact.rows.map((row) => row.amount)).toEqual([-1.2, -12.5]);
  });

  it("reads three decimals as such in a currency that has them", () => {
    const table = parseCsv(
      "Date,Amount,Description\n2026-12-01,-3.250,Tea\n2026-12-02,12.500,Back",
    );
    const amounts = (digits: number) =>
      readStatement(table, detectColumns(table), { digits }).rows.map((row) => row.amount);
    expect(amounts(3)).toEqual([-3.25, 12.5]);
    expect(amounts(2)).toEqual([-3250, 12500]);
    expect(parseAmount("12.500", { digits: 3 })).toBe(12.5);
    expect(parseAmount("1,234.500", { digits: 3 })).toBe(1234.5);
    expect(parseAmount("1.234.500", { digits: 3 })).toBe(1234500);
  });

  it("reads an ING export with Af/Bij and decimal commas", () => {
    const { rows } = read(
      [
        '"Datum";"Naam / Omschrijving";"Rekening";"Tegenrekening";"Code";"Af Bij";"Bedrag (EUR)";"Mededelingen"',
        '"20260913";"Albert Heijn 1234";"NL01INGB0000000001";"";"BA";"Af";"12,34";"Pas 001"',
        '"20260914";"Werkgever BV";"NL01INGB0000000001";"";"OV";"Bij";"2.500,00";"Salaris"',
      ].join("\n"),
    );
    expect(rows).toEqual([
      { date: "2026-09-13", amount: -12.34, description: "Albert Heijn 1234" },
      { date: "2026-09-14", amount: 2500, description: "Werkgever BV" },
    ]);
  });

  it("reads a Revolut export and leaves out payments that never went through", () => {
    const { rows, skipped } = read(
      [
        "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance",
        "CARD_PAYMENT,Current,2026-09-01 10:00:00,2026-09-02 11:00:00,Bolt,-8.50,0.00,EUR,COMPLETED,91.50",
        "CARD_PAYMENT,Current,2026-09-01 10:00:00,,Hotel,-99.00,0.00,EUR,REVERTED,",
      ].join("\r\n"),
    );
    expect(rows).toEqual([{ date: "2026-09-02", amount: -8.5, description: "Bolt" }]);
    expect(skipped).toEqual([{ line: 2, reason: "Not completed" }]);
  });

  it("reads separate money in and money out columns", () => {
    const { rows } = read(
      "Date,Description,Debit,Credit\n31/01/2026,Rent,950.00,\n01/02/2026,Salary,,2000.00",
    );
    expect(rows.map((row) => [row.date, row.amount])).toEqual([
      ["2026-01-31", -950],
      ["2026-02-01", 2000],
    ]);
  });

  it("works out US dates from a day past the 12th", () => {
    const { rows } = read('Date,Payee,Amount\n03/04/2026,A,-1.00\n03/25/2026,"B, Inc",-2.00');
    expect(rows).toEqual([
      { date: "2026-03-04", amount: -1, description: "A" },
      { date: "2026-03-25", amount: -2, description: "B, Inc" },
    ]);
  });

  it("finds the columns when there is no header row", () => {
    const { rows } = read(
      "100200300;2026-01-02;Coffee at the corner;-3,50\n100200300;2026-01-03;Books and paper;-20,00",
    );
    expect(rows[0]).toEqual({
      date: "2026-01-02",
      amount: -3.5,
      description: "Coffee at the corner",
    });
  });

  it("skips the account details some banks print above the table", () => {
    const { rows } = read("Account,123\nDate,Description,Amount\n2026-01-02,Tea,-2.00");
    expect(rows).toHaveLength(1);
  });
});

describe("statementCurrency", () => {
  it.each([
    ["Datum;Naam;Bedrag (EUR)\n2026-01-02;Tea;-2,00", "EUR"],
    ["Date,Description,Amount,Currency\n2026-01-02,Tea,-2.00,GBP", "GBP"],
    ["Date,Description,Amount\n2026-01-02,Tea,-2.00", null],
  ])("%s", (text, expected) => {
    const table = parseCsv(text);
    expect(statementCurrency(table, detectColumns(table))).toBe(expected);
  });
});

describe("parseAmount", () => {
  it.each([
    ["1.234,56", 1234.56],
    ["1,234.56", 1234.56],
    ["(12.30)", -12.3],
    ["€ -5,00", -5],
    ["12.30-", -12.3],
    ["1,234", 1234],
    ["1.234", 1234],
    ["385.000", 385_000],
    ["1.234.567", 1_234_567],
    ["0,125", 0.125],
    ["1234,5", 1234.5],
    ["1500", 1500],
    ["1234.500", 1234.5],
    ["EUR 1 234,50", 1234.5],
    ["abc", null],
    ["", null],
  ])("%s", (text, expected) => expect(parseAmount(text)).toBe(expected));
});

describe("parseQuantity", () => {
  it.each([
    ["0,125", 0.125],
    ["1.125", 1.125],
    ["1,125", 1.125],
    ["1.234,5", 1234.5],
    ["12", 12],
  ])("%s", (text, expected) => expect(parseQuantity(text)).toBe(expected));
});

describe("parseDate", () => {
  it.each([
    ["5 Jan 2026", "2026-01-05"],
    ["12-mrt-2026", "2026-03-12"],
    ["Mar 4, 2026", "2026-03-04"],
    ["31/02/2026", null],
    ["12345678", null],
  ])("%s", (text, expected) => expect(parseDate(text)).toBe(expected));
});
