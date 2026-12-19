import { Hono } from "hono";
import { z } from "zod";

import { selectRateSchema } from "../../db/schema/rates";
import { codeParamSchema, documented, jsonError, validate } from "../../lib/http";
import { ratesOn } from "../../lib/rates";
import { requireAuth, type AuthEnv } from "../../middleware/auth";
import { errorSchema } from "../../utils/error";
import { rateQuerySchema } from "./types";

export const rateRoutes = new Hono<AuthEnv>()
  .use(requireAuth)
  .get(
    "/",
    documented({
      tags: ["Rates"],
      summary: "Get all exchange rates",
      description:
        "Retrieve exchange rates for a given date (defaults to latest available) with optional base currency conversion",
      responses: { 200: z.array(selectRateSchema), 401: errorSchema, 404: errorSchema },
    }),
    validate("query", rateQuerySchema),
    async (c) => {
      const rates = await ratesOn(c.get("db"), c.req.valid("query"));
      if (!rates) return jsonError(c, 404, "Base currency not found");
      if (rates.length === 0) return jsonError(c, 404, "No exchange rates available");
      return c.json(rates, 200);
    },
  )
  .get(
    "/:code",
    documented({
      tags: ["Rates"],
      summary: "Get rate by currency code",
      description:
        "Retrieve exchange rate for a specific currency on a given date (defaults to latest) with optional base conversion",
      responses: { 200: selectRateSchema, 401: errorSchema, 404: errorSchema },
    }),
    validate("param", codeParamSchema),
    validate("query", rateQuerySchema),
    async (c) => {
      const { code } = c.req.valid("param");
      const rates = await ratesOn(c.get("db"), c.req.valid("query"));
      if (!rates) return jsonError(c, 404, "Base currency not found");
      const found = rates.find((item) => item.currency_code === code);
      if (!found) return jsonError(c, 404, "Rate not found");
      return c.json(found, 200);
    },
  );
