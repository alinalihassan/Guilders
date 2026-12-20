import { AsyncLocalStorage } from "node:async_hooks";

import { apiKey } from "@better-auth/api-key";
import { cimd } from "@better-auth/cimd";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { expo } from "@better-auth/expo";
import { dash } from "@better-auth/infra";
import { mcp } from "@better-auth/mcp";
import { passkey } from "@better-auth/passkey";
import { stripe } from "@better-auth/stripe";
import ChangeEmail from "@guilders/transactional/emails/change-email";
import PasswordResetEmail from "@guilders/transactional/emails/password-reset";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { bearer, jwt, openAPI, testUtils, twoFactor } from "better-auth/plugins";
import { env as cfEnv, waitUntil } from "cloudflare:workers";
import { Stripe } from "stripe";

import * as authSchema from "../db/schema/auth";
import { seedDefaultCategoriesForUser } from "./categories";
import { createDb, type Database } from "./db";
import { sendEmail } from "./email";
import { sharedDomain } from "./site";
import { enqueueUserDeleteCleanupJobs } from "./user-delete-cleanup";

function stripePlugin() {
  const secret = process.env.STRIPE_SECRET_KEY;
  const priceId = process.env.STRIPE_PRO_PRICE_ID;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !priceId || !webhookSecret) return null;

  const stripeSDK = new Stripe(secret);
  return stripe({
    stripeClient: stripeSDK,
    stripeWebhookSecret: webhookSecret,
    createCustomerOnSignUp: true,
    subscription: {
      enabled: true,
      plans: [
        {
          name: "pro",
          priceId,
          freeTrial: {
            days: 14,
          },
        },
      ],
    },
  });
}

export function getMcpResource() {
  return `${process.env.BACKEND_URL}/mcp`;
}

/** OAuth/OIDC issuer. Auth is mounted at `/api/auth`, so tokens use this — not `BACKEND_URL`. */
export function getAuthIssuer() {
  return `${process.env.BACKEND_URL}/api/auth`;
}

/** Building this takes over 100 ms of work. Use `withAuth` to handle a request. */
export function createAuth(db?: Database) {
  const authDb = db ?? createDb();
  const baseUrl = process.env.BACKEND_URL;
  const mcpResource = `${baseUrl}/mcp`;
  const cookieDomain = sharedDomain(baseUrl, process.env.DASHBOARD_URL);
  const stripeAuth = stripePlugin();

  return betterAuth({
    baseURL: baseUrl,
    database: drizzleAdapter(authDb, {
      provider: "pg",
      schema: authSchema,
    }),
    appName: "Guilders",
    secret: process.env.BETTER_AUTH_SECRET,
    advanced: {
      ...(cookieDomain && {
        crossSubDomainCookies: { enabled: true, domain: cookieDomain },
      }),
      backgroundTasks: {
        handler: (task: Promise<unknown>) => {
          waitUntil(task);
        },
      },
    },
    user: {
      additionalFields: {
        currency: {
          type: "string",
          required: false,
          defaultValue: "EUR",
        },
        timeFormat: {
          type: "string",
          required: false,
          defaultValue: "24",
        },
        country: {
          type: "string",
          required: false,
          input: true,
        },
      },
      changeEmail: {
        enabled: true,
      },
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => {
          try {
            await enqueueUserDeleteCleanupJobs(cfEnv, user.id);
          } catch (error) {
            console.error("[deleteUser] Failed to enqueue cleanup jobs:", {
              userId: user.id,
              error: error instanceof Error ? error.message : error,
            });
            throw new APIError("INTERNAL_SERVER_ERROR", {
              message: "Failed to prepare account deletion. Please try again.",
            });
          }
        },
      },
    },
    account: {
      modelName: "user_account",
    },
    emailVerification: {
      // Required to send the verification email
      sendVerificationEmail: async ({ user, url }) => {
        waitUntil(
          sendEmail({
            to: user.email,
            subject: "Verify your new email",
            react: (
              <ChangeEmail
                dashboardUrl={process.env.DASHBOARD_URL}
                newEmail={user.email}
                verifyUrl={url}
              />
            ),
          }),
        );
      },
    },
    emailAndPassword: {
      enabled: true,
      sendResetPassword: async ({ user, url }) => {
        waitUntil(
          sendEmail({
            to: user.email,
            subject: "Reset your password",
            react: (
              <PasswordResetEmail
                dashboardUrl={process.env.DASHBOARD_URL}
                userEmail={user.email}
                resetUrl={url}
              />
            ),
          }),
        );
      },
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            await seedDefaultCategoriesForUser(authDb, user.id);
          },
        },
      },
    },
    plugins: [
      dash({
        apiKey: process.env.BETTER_AUTH_API_KEY,
        activityTracking: {
          enabled: true,
        },
      }),
      apiKey(),
      twoFactor(),
      // Nothing reads the header, and signing one for each session lookup takes another query.
      jwt({ disableSettingJwtHeader: true }),
      passkey({
        // A passkey works on the page it was made on, which is the dashboard.
        rpID: cookieDomain ?? new URL(process.env.DASHBOARD_URL).hostname,
        rpName: "Guilders",
      }),
      bearer(),
      mcp({
        loginPage: `${baseUrl}/oauth/sign-in`,
        consentPage: `${baseUrl}/oauth/consent`,
        resource: mcpResource,
        scopes: ["openid", "profile", "email", "offline_access", "read", "write"],
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
      }),
      cimd({
        // Workers refuse `redirect: "error"`. The plugin turns down the redirect this returns.
        fetchClientMetadataResource: (input, init) => fetch(input, { ...init, redirect: "manual" }),
        metadataProfile: "mcp-2026-07-28",
      }),
      openAPI({ disableDefaultReference: true }),
      expo(),
      ...(stripeAuth ? [stripeAuth] : []),
      ...(process.env.VITEST === "true" ? [testUtils()] : []),
    ],
    trustedOrigins: [
      new URL(process.env.DASHBOARD_URL).origin,
      new URL(baseUrl).origin,
      // The mobile app (`apps/mobile`, scheme in its app.json).
      "guilders://",
    ],
  });
}

type Auth = ReturnType<typeof createAuth>;

const requestDb = new AsyncLocalStorage<Database>();
/** Passes everything on to the database of the request that is being handled. */
const currentDb = new Proxy({} as Database, {
  get(_target, key) {
    const db = requestDb.getStore();
    if (!db) throw new Error("Better Auth was used outside withAuth");
    const value = Reflect.get(db, key);
    return typeof value === "function" ? value.bind(db) : value;
  },
});
let sharedAuth: Auth | undefined;

/**
 * Better Auth for one request. The instance is shared, but a Worker can't use a connection that
 * another request opened, so each request brings its own database.
 */
export function withAuth<T>(
  use: (auth: Auth) => T | Promise<T>,
  db: Database = createDb(),
): Promise<T> {
  return requestDb.run(db, async () => {
    let auth = sharedAuth;
    if (!auth) {
      auth = createAuth(currentDb);
      // Only shared once it is ready: waiting for work of another request isn't allowed either.
      await auth.$context;
      sharedAuth ??= auth;
    }
    return use(auth);
  });
}

/** Lazily-created instance for OpenAPI schema generation and CLI */
let _auth: ReturnType<typeof createAuth>;
export function getAuth() {
  return (_auth ??= createAuth());
}
