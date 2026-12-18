import { Hono } from "hono";
import { z } from "zod";

import { selectAccountSchema } from "../../db/schema/accounts";
import { selectTradeSchema } from "../../db/schema/trades";
import {
  createAccount,
  deleteAccount,
  deleteValuation,
  listValuations,
  saveValuation,
  updateAccount,
} from "../../lib/accounts";
import { computeAccountHistory } from "../../lib/balance-history";
import { documented, idParamSchema, jsonError, successSchema, validate } from "../../lib/http";
import { getCoinQuote } from "../../lib/market";
import { getPerformance } from "../../lib/performance";
import { createTrade, deleteTrade, listTrades } from "../../lib/trades";
import { readWallet, type Wallet } from "../../lib/wallets";
import { requireAuth, type AuthEnv } from "../../middleware/auth";
import { errorSchema } from "../../utils/error";
import { createTradeSchema, performanceSchema } from "./trade-types";
import {
  createAccountBodySchema,
  dateRangeQuerySchema,
  updateAccountSchema,
  valuationSchema,
} from "./types";

const accountWithChildrenSchema = z.object({
  account: selectAccountSchema,
  children: z.array(selectAccountSchema),
});

const snapshotResponseSchema = z.object({
  snapshots: z.array(
    z.object({
      date: z.string(),
      balance: z.string(),
      currency: z.string(),
    }),
  ),
});

export const accountRoutes = new Hono<AuthEnv>()
  .use(requireAuth)
  .get(
    "/",
    documented({
      tags: ["Accounts"],
      summary: "Get all accounts",
      description: "Retrieve all accounts for the authenticated user",
      responses: { 200: z.array(selectAccountSchema) },
    }),
    async (c) => {
      const user = c.get("user");
      const db = c.get("db");
      const accounts = await db.query.account.findMany({
        where: {
          user_id: user.id,
        },
        with: {
          institutionConnection: {
            with: {
              institution: {
                with: {
                  provider: true,
                },
              },
            },
          },
        },
      });

      return c.json(accounts, 200);
    },
  )
  .post(
    "/",
    documented({
      tags: ["Accounts"],
      summary: "Create account",
      description: "Create a new account with auto-calculated type from subtype",
      responses: {
        200: selectAccountSchema,
        400: errorSchema,
        404: errorSchema,
        500: errorSchema,
      },
    }),
    validate("json", createAccountBodySchema),
    async (c) => {
      const { wallet_address: address, type: _type, ...body } = c.req.valid("json");
      const user = c.get("user");
      const db = c.get("db");

      let wallet: Wallet | null = null;
      if (address) {
        try {
          wallet = await readWallet(address);
        } catch (error) {
          console.warn("[wallets]", error instanceof Error ? error.message : error);
          return jsonError(c, 500, "That network can't be reached right now. Try again later.");
        }
        if (!wallet) return jsonError(c, 400, "This isn't a Bitcoin, Ethereum or Solana address");
        const quote = await getCoinQuote(wallet.coin, body.currency);
        if (!quote) return jsonError(c, 500, "Prices can't be reached right now. Try again later.");
        body.units = wallet.units.toFixed(8);
        body.ticker = quote.symbol;
        body.currency = quote.currency;
      }
      const created = await createAccount(db, user.id, {
        ...body,
        provider_account_id: wallet?.reference,
      });
      return c.json(created, 200);
    },
  )
  .get(
    "/:id/balance-history",
    documented({
      tags: ["Balance History"],
      summary: "Get account balance history",
      description:
        "Returns daily balances from what was written down, transactions and market prices",
      responses: { 200: snapshotResponseSchema, 404: errorSchema },
    }),
    validate("param", idParamSchema),
    validate("query", dateRangeQuerySchema),
    async (c) => {
      const { id } = c.req.valid("param");
      const query = c.req.valid("query");
      const user = c.get("user");
      const db = c.get("db");

      const accountResult = await db.query.account.findFirst({
        where: {
          id,
          user_id: user.id,
        },
      });

      if (!accountResult) {
        return jsonError(c, 404, "Account not found");
      }

      const snapshots = await computeAccountHistory(db, user.id, id, query.from, query.to);
      if (!snapshots) {
        return jsonError(c, 404, "Account not found");
      }

      return c.json({ snapshots }, 200);
    },
  )
  .get(
    "/:id/valuation",
    documented({
      tags: ["Balance History"],
      summary: "Get the values you filled in",
      description: "What the user said the account was worth, newest first",
      responses: { 200: z.array(valuationSchema), 404: errorSchema },
    }),
    validate("param", idParamSchema),
    async (c) =>
      c.json(await listValuations(c.get("db"), c.get("user").id, c.req.valid("param").id), 200),
  )
  .put(
    "/:id/valuation",
    documented({
      tags: ["Balance History"],
      summary: "Save what an account was worth on a day",
      description:
        "For things without a price of their own, such as a house or a car. Today's value also becomes the value of the account.",
      responses: { 200: successSchema, 400: errorSchema, 404: errorSchema },
    }),
    validate("param", idParamSchema),
    validate("json", valuationSchema),
    async (c) => {
      await saveValuation(
        c.get("db"),
        c.get("user").id,
        c.req.valid("param").id,
        c.req.valid("json"),
      );
      return c.json({ success: true }, 200);
    },
  )
  .delete(
    "/:id/valuation/:date",
    documented({
      tags: ["Balance History"],
      summary: "Remove a value you filled in",
      responses: { 200: successSchema, 400: errorSchema, 404: errorSchema },
    }),
    validate("param", idParamSchema.extend({ date: z.iso.date() })),
    async (c) => {
      const { id, date } = c.req.valid("param");
      await deleteValuation(c.get("db"), c.get("user").id, id, date);
      return c.json({ success: true }, 200);
    },
  )
  .get(
    "/:id/performance",
    documented({
      tags: ["Trades"],
      summary: "Get what an investment has earned",
      description:
        "Gains, dividends and the yearly return of an investment account or a single holding",
      responses: { 200: performanceSchema, 404: errorSchema },
    }),
    validate("param", idParamSchema),
    async (c) =>
      c.json(await getPerformance(c.get("db"), c.get("user").id, c.req.valid("param").id), 200),
  )
  .get(
    "/:id/trade",
    documented({
      tags: ["Trades"],
      summary: "Get purchases and sales",
      description: "Of everything in an investment account, or of a single holding, newest first",
      responses: { 200: z.array(selectTradeSchema), 404: errorSchema },
    }),
    validate("param", idParamSchema),
    async (c) =>
      c.json(await listTrades(c.get("db"), c.get("user").id, c.req.valid("param").id), 200),
  )
  .post(
    "/:id/trade",
    documented({
      tags: ["Trades"],
      summary: "Add a purchase or sale",
      description: "Also changes how much the holding has, and what was paid for it",
      responses: { 200: selectTradeSchema, 400: errorSchema, 404: errorSchema },
    }),
    validate("param", idParamSchema),
    validate("json", createTradeSchema),
    async (c) => {
      const { traded_at: tradedAt, ...body } = c.req.valid("json");
      const created = await createTrade(c.get("db"), c.get("user").id, c.req.valid("param").id, {
        ...body,
        traded_at: new Date(tradedAt),
      });
      return c.json(created, 200);
    },
  )
  .delete(
    "/trade/:id",
    documented({
      tags: ["Trades"],
      summary: "Remove a trade you added",
      responses: { 200: successSchema, 400: errorSchema, 404: errorSchema, 409: errorSchema },
    }),
    validate("param", idParamSchema),
    async (c) => {
      await deleteTrade(c.get("db"), c.get("user").id, c.req.valid("param").id);
      return c.json({ success: true }, 200);
    },
  )
  .get(
    "/:id",
    documented({
      tags: ["Accounts"],
      summary: "Get account by ID",
      description: "Retrieve a specific account with its children",
      responses: { 200: accountWithChildrenSchema, 404: errorSchema },
    }),
    validate("param", idParamSchema),
    async (c) => {
      const { id } = c.req.valid("param");
      const user = c.get("user");
      const db = c.get("db");

      const accountResult = await db.query.account.findFirst({
        where: {
          id,
          user_id: user.id,
        },
        with: {
          institutionConnection: {
            with: {
              institution: {
                with: {
                  provider: true,
                },
              },
            },
          },
        },
      });

      if (!accountResult) {
        return jsonError(c, 404, "Account not found");
      }

      const children = await db.query.account.findMany({
        where: {
          parent: id,
        },
      });

      return c.json(
        {
          account: accountResult,
          children,
        },
        200,
      );
    },
  )
  .put(
    "/:id",
    documented({
      tags: ["Accounts"],
      summary: "Update account",
      description: "Update an account with automatic type recalculation if subtype changed",
      responses: { 200: selectAccountSchema, 409: errorSchema, 404: errorSchema, 500: errorSchema },
    }),
    validate("param", idParamSchema),
    validate("json", updateAccountSchema),
    async (c) => {
      const { type: _type, ...body } = c.req.valid("json");
      return c.json(
        await updateAccount(c.get("db"), c.get("user").id, c.req.valid("param").id, body),
        200,
      );
    },
  )
  .delete(
    "/:id",
    documented({
      tags: ["Accounts"],
      summary: "Delete account",
      description: "Delete an account you added yourself, and all its children",
      responses: { 200: successSchema, 404: errorSchema, 409: errorSchema },
    }),
    validate("param", idParamSchema),
    async (c) => {
      await deleteAccount(c.get("db"), c.get("user").id, c.req.valid("param").id);
      return c.json({ success: true }, 200);
    },
  );
