import { expect, test } from "vitest";

import { boolean, day, number, oneOf, searchParams, text, yearMonth } from "./search-params";

const read = searchParams({
  q: text,
  from: day,
  month: yearMonth,
  account: number,
  review: boolean,
  type: oneOf("income", "spending"),
});

test("keeps what makes sense", () => {
  const search = {
    q: "ah",
    from: "2024-02-29",
    month: "2026-12",
    account: 4,
    review: false,
    type: "income",
  };
  expect(read(search)).toEqual(search);
});

test("leaves out everything else", () => {
  expect(
    read({ q: 4, from: "2026-02-30", month: "2026-13", account: "4", type: "x", other: 1 }),
  ).toEqual({});
  expect(read({ from: "2026-2-3", month: "2026-1", account: Number.NaN })).toEqual({});
});
