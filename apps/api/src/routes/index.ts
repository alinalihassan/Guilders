import { Hono } from "hono";
import { describeRoute } from "hono-openapi";

import { withAuth } from "../lib/auth";
import { BILLING_PAUSED, CHAT_PAUSED } from "../lib/features";
import { jsonError } from "../lib/http";
import { apiKeyRateLimit } from "../middleware/rate-limit";
import { accountRoutes } from "./account";
import { balanceHistoryRoutes } from "./balance-history";
import { billingRoutes } from "./billing";
import { categoryRoutes } from "./category";
import { chatRoutes } from "./chat";
import { connectionsRoutes } from "./connections";
import { conversationRoutes } from "./conversation";
import { countryRoutes } from "./country";
import { currencyRoutes } from "./currency";
import { documentRoutes } from "./document";
import { exportRoutes } from "./export";
import { geoRoutes } from "./geo";
import { insightsRoutes } from "./insights";
import { institutionRoutes } from "./institution";
import { institutionConnectionRoutes } from "./institution-connection";
import { marketRoutes } from "./market";
import { merchantRoutes } from "./merchant";
import { providerRoutes } from "./provider";
import { providerConnectionRoutes } from "./provider-connection";
import { pushTokenRoutes } from "./push-token";
import { rateRoutes } from "./rate";
import { ruleRoutes } from "./rule";
import { tagRoutes } from "./tag";
import { transactionRoutes } from "./transaction";
import { transactionToolRoutes } from "./transaction/tools";
import { webhookRoutes } from "./webhook";

export const api = new Hono()
  .use(apiKeyRateLimit)
  .use("/chat/*", (c, next) =>
    CHAT_PAUSED ? Promise.resolve(jsonError(c, 403, "The AI advisor is paused")) : next(),
  )
  .use("/billing/*", (c, next) =>
    BILLING_PAUSED ? Promise.resolve(jsonError(c, 403, "Billing is paused")) : next(),
  )
  .all("/auth/*", describeRoute({ hide: true }), (c) => withAuth((auth) => auth.handler(c.req.raw)))
  .route("/account", accountRoutes)
  .route("/billing", billingRoutes)
  .route("/balance-history", balanceHistoryRoutes)
  .route("/category", categoryRoutes)
  .route("/chat", chatRoutes)
  .route("/connections", connectionsRoutes)
  .route("/conversation", conversationRoutes)
  .route("/country", countryRoutes)
  .route("/currency", currencyRoutes)
  .route("/document", documentRoutes)
  .route("/export", exportRoutes)
  .route("/geo", geoRoutes)
  .route("/market", marketRoutes)
  .route("/merchant", merchantRoutes)
  .route("/rate", rateRoutes)
  .route("/provider", providerRoutes)
  .route("/institution", institutionRoutes)
  .route("/provider-connection", providerConnectionRoutes)
  .route("/institution-connection", institutionConnectionRoutes)
  .route("/rule", ruleRoutes)
  .route("/tag", tagRoutes)
  .route("/push-token", pushTokenRoutes)
  .route("/insights", insightsRoutes)
  .route("/transaction", transactionToolRoutes)
  .route("/transaction", transactionRoutes)
  .route("/webhook", webhookRoutes);
