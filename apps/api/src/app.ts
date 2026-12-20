import { Scalar } from "@scalar/hono-api-reference";
import { Hono } from "hono";
import { openAPIRouteHandler } from "hono-openapi";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";

import { validateEnv } from "./env";
import { openApiDocumentation, scalarThemeCss } from "./lib/openapi";
import { ServiceError } from "./lib/service-error";
import { isOwnOrigin } from "./lib/site";
import { api } from "./routes";
import { oauthPagesRoutes } from "./routes/oauth-pages";
import { oauthWellKnownRoutes } from "./routes/oauth-well-known";

validateEnv();

/** How long a browser may skip asking again whether it can send a change. */
const PREFLIGHT_SECONDS = 2 * 60 * 60;
const ownPages = cors({
  origin: (origin) => origin,
  credentials: true,
  maxAge: PREFLIGHT_SECONDS,
});
/** Others can call the API with a key or token, but never with someone's login cookie. */
const otherSites = cors({ origin: "*" });

export const app = new Hono()
  .use("*", (c, next) => (isOwnOrigin(c.req.header("origin")) ? ownPages : otherSites)(c, next))
  .route("/", oauthPagesRoutes)
  .route("/", oauthWellKnownRoutes)
  .route("/api", api);

app.get(
  "/openapi/json",
  openAPIRouteHandler(app, {
    documentation: openApiDocumentation,
  }),
);

app.get(
  "/openapi",
  Scalar({
    url: "/openapi/json",
    hideClientButton: true,
    telemetry: false,
    hideDarkModeToggle: true,
    customCss: scalarThemeCss,
  }),
);

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return err.getResponse();
  }
  if (err instanceof ServiceError) return c.json({ error: err.message }, err.status);
  // A database error spells out the query and its values, so the details stay in the log.
  console.error("API Error:", err);
  return c.json({ error: "Something went wrong. Try again later." }, 500);
});

export type App = typeof app;
export default app;
