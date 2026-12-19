import { Hono } from "hono";
import { z } from "zod";

import { selectTransactionSchema } from "../../db/schema/transactions";
import { documented, idParamSchema, successSchema, validate } from "../../lib/http";
import {
  createTransaction,
  deleteTransaction,
  getTransaction,
  updateTransaction,
  withTags,
} from "../../lib/transactions";
import { requireAuth, type AuthEnv } from "../../middleware/auth";
import { errorSchema } from "../../utils/error";
import { createTransactionSchema, transactionQuerySchema } from "./types";

export const transactionRoutes = new Hono<AuthEnv>()
  .use(requireAuth)
  .get(
    "/",
    documented({
      tags: ["Transactions"],
      summary: "Get all transactions",
      description:
        "Retrieve all transactions for the authenticated user, optionally filtered by account",
      responses: { 200: z.array(selectTransactionSchema) },
    }),
    validate("query", transactionQuerySchema),
    async (c) => {
      const query = c.req.valid("query");
      const user = c.get("user");
      const db = c.get("db");

      const rows = await db.query.transaction.findMany({
        where: {
          ...(query.accountId !== undefined ? { account_id: query.accountId } : {}),
          account: {
            user_id: user.id,
          },
        },
        with: {
          transactionTags: {
            with: {
              tag: true,
            },
          },
        },
        orderBy: (transactions, { desc }) => desc(transactions.timestamp),
      });

      return c.json(rows.map(withTags), 200);
    },
  )
  .post(
    "/",
    documented({
      tags: ["Transactions"],
      summary: "Create transaction",
      description: "Create a new transaction and update the associated account balance",
      responses: {
        200: selectTransactionSchema,
        400: errorSchema,
        404: errorSchema,
        500: errorSchema,
      },
    }),
    validate("json", createTransactionSchema),
    async (c) =>
      c.json(await createTransaction(c.get("db"), c.get("user").id, c.req.valid("json")), 200),
  )
  .get(
    "/:id",
    documented({
      tags: ["Transactions"],
      summary: "Get transaction by ID",
      description: "Retrieve a specific transaction by its ID",
      responses: { 200: selectTransactionSchema, 404: errorSchema },
    }),
    validate("param", idParamSchema),
    async (c) =>
      c.json(await getTransaction(c.get("db"), c.get("user").id, c.req.valid("param").id), 200),
  )
  .put(
    "/:id",
    documented({
      tags: ["Transactions"],
      summary: "Update transaction",
      description: "Update a transaction and adjust the associated account balance",
      responses: {
        200: selectTransactionSchema,
        400: errorSchema,
        409: errorSchema,
        404: errorSchema,
        500: errorSchema,
      },
    }),
    validate("param", idParamSchema),
    validate("json", createTransactionSchema),
    async (c) =>
      c.json(
        await updateTransaction(
          c.get("db"),
          c.get("user").id,
          c.req.valid("param").id,
          c.req.valid("json"),
        ),
        200,
      ),
  )
  .delete(
    "/:id",
    documented({
      tags: ["Transactions"],
      summary: "Delete transaction",
      description: "Delete a transaction and revert the associated account balance",
      responses: { 200: successSchema, 404: errorSchema, 500: errorSchema },
    }),
    validate("param", idParamSchema),
    async (c) => {
      await deleteTransaction(c.get("db"), c.get("user").id, c.req.valid("param").id);
      return c.json({ success: true }, 200);
    },
  );
