import { z } from "zod";

const amount = (decimals: number) =>
  z
    .string()
    .trim()
    .regex(new RegExp(`^\\d{1,11}(\\.\\d{1,${decimals}})?$`), "Fill in a number, such as 12.5");

export const createTradeSchema = z.object({
  side: z.enum(["buy", "sell"]),
  units: amount(8).refine((value) => Number(value) > 0, "Fill in how many"),
  amount: amount(4).describe("Paid or received in total, in the holding's currency, with costs"),
  fee: amount(4).optional().describe("The part of the amount that was costs"),
  traded_at: z.iso.datetime({ offset: true }),
});
export type CreateTrade = z.infer<typeof createTradeSchema>;

const money = z.string();
export const performanceSchema = z.object({
  currency: z.string(),
  value: money,
  cost: money.nullable(),
  unrealized_gain: money.nullable(),
  realized_gain: money,
  dividends: money,
  fees: money,
  total_gain: money,
  annual_return: z.number().nullable().describe("0.07 is 7% a year"),
  positions: z.array(
    z.object({
      account_id: z.number().nullable(),
      symbol: z.string(),
      name: z.string(),
      image: z.string().nullable(),
      units: z.string(),
      value: money,
      cost: money.nullable(),
      unrealized_gain: money.nullable(),
      realized_gain: money,
      bought: money.describe("What was paid for everything ever bought"),
      trades: z.number(),
      first_trade: z.string().nullable(),
      last_trade: z.string().nullable(),
    }),
  ),
  trades: z.number(),
  earned: z
    .array(z.object({ date: z.string(), value: z.number() }))
    .describe("What sales and dividends had brought in by each day"),
});
