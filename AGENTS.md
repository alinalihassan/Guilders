# Guilders — Agent Guide

## Overview

Guilders is an open-source, self-hostable personal finance platform. It brings manual accounts and imported bank statements into a single dashboard, works out merchants, categories, transfers and recurring bills, and exposes a developer-friendly API with MCP support so external tools and AI agents can read and write financial data on the user's behalf.

**Live instances:**

| Service   | URL                            |
| --------- | ------------------------------ |
| API       | https://guilders.app/api       |
| Dashboard | https://dashboard.guilders.app |
| Website   | https://guilders.app           |
| Docs      | https://docs.guilders.app      |

**Paused (no company behind the project):** SnapTrade and Teller connections, the built-in AI chat and Stripe billing. `apps/api/src/lib/features.ts` is the switch; their routes answer 403 and scheduled syncs skip them. Code and data stay. The dashboard chat UI was removed and lives in git history. EnableBanking, Trading212 and LunchFlow work with the user's own key, and so do CSV import and MCP.

## Monorepo Structure

```
guilders/
├── apps/
│   ├── api/           Hono API on Cloudflare Workers
│   ├── dashboard/     TanStack Start + Vite web dashboard
│   ├── docs/          Fumadocs documentation site
│   ├── website/       Astro marketing site
│   └── mobile/        Expo / React Native mobile app (ignore unless asked)
├── packages/
│   ├── transactional/ React Email templates
│   └── tsconfig/      Shared TypeScript configs
```

**Package manager:** Bun 1.4.5
**Linting:** oxlint
**Formatting:** oxfmt

## Tech Stack

| Layer         | Technology                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------------- |
| API Framework | Hono 4 (Cloudflare Workers) + Zod 4 Standard Schema validation + Hono RPC                                  |
| Database      | PostgreSQL (Neon serverless) via Drizzle ORM                                                               |
| Auth          | Better Auth (session cookies, bearer, passkeys, API keys, OAuth) + dash plugin                             |
| AI            | Vercel AI SDK via Workers AI binding (`env.AI`) and AI Gateway id `guilders-ai-gateway`                    |
| MCP           | `@modelcontextprotocol/server` — OAuth-authenticated (2026-07-28)                                          |
| Dashboard     | TanStack Start + Vite, React 19, Tailwind CSS, shadcn/ui, hand-written SVG charts, Zustand, TanStack Query |
| Mobile        | Expo 58, React Native 0.88, Expo Router (native tabs), TanStack Query, Hono RPC                            |
| Docs          | Fumadocs 17 (Next.js), OpenAPI integration                                                                 |
| Email         | Cloudflare Email Sending + React Email                                                                     |
| Payments      | Stripe (via Better Auth Stripe plugin)                                                                     |
| Storage       | Cloudflare R2 (public + per-user buckets)                                                                  |
| Providers     | EnableBanking (open banking), SnapTrade (brokerages), Teller, LunchFlow (BYO API key)                      |

## Data Model

### Core Entities

**Accounts** are the central entity. Each account belongs to a user and has a type, subtype, value, and currency.

- **Types:** `asset`, `liability`
- **Subtypes:** `depository`, `brokerage`, `crypto`, `property`, `vehicle`, `creditcard`, `loan`, `stock`
- **Manual accounts** have no `institution_connection_id`; **synced accounts** are linked to one.

**Transactions** belong to accounts. They carry an amount, currency, date, description, and optional category. `kind` is `standard`, `transfer` or `refund`; `category_source` says what decided the category; `reviewed_at` marks the ones the user checked.

**Categories** are user-scoped and hierarchical (via `parent_id`). Each has a name, color, icon, classification (`expense` / `income`) and an optional `monthly_budget` in the user's currency, which covers its subcategories too.

### Provider / Institution Hierarchy

```
Provider  (e.g. EnableBanking, SnapTrade)
  └─ Institution  (e.g. Revolut, Fidelity)
       └─ Provider Connection  (user ↔ provider auth)
            └─ Institution Connection  (connection to a specific bank)
                 └─ Accounts  →  Transactions
```

### Database Schema

Schema files live in `apps/api/src/db/schema/`:

| File              | Tables                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `auth.ts`         | user (incl. `lastActiveAt`, `country`, currency prefs), session, user_account, apikey, twoFactor, passkey, OAuth, subscription |
| `accounts.ts`     | account                                                                                                                        |
| `transactions.ts` | transaction (incl. `notes`, `kind`, `category_source`, `reviewed_at`)                                                          |
| `categories.ts`   | category                                                                                                                       |
| `tags.ts`         | tag, transaction_tag                                                                                                           |
| `rules.ts`        | rule, rule_account (rule_tag is in `tags.ts`)                                                                                  |
| `recurring.ts`    | recurring_decision (user kept or dismissed a recurring payment), recurring_plan (one the user added)                           |
| `providers.ts`    | provider, institution, provider_connection, institution_connection                                                             |
| `currencies.ts`   | currency, rate                                                                                                                 |
| `countries.ts`    | country                                                                                                                        |
| `balances.ts`     | daily balances, and valuations the user stated                                                                                 |
| `transfers.ts`    | transfer (links both sides)                                                                                                    |
| `trades.ts`       | trade (bought or sold)                                                                                                         |
| `documents.ts`    | documents                                                                                                                      |
| `webhooks.ts`     | webhook                                                                                                                        |
| `push.ts`         | push_token (a phone that gets notifications)                                                                                   |
| `relations.ts`    | Drizzle relation definitions                                                                                                   |

### Database, Docker, and migrations

Local Postgres is `docker-compose.yml` at the repo root (`postgres:17-alpine`, `guilders` / `postgres` / `postgres`, host port **5433**).

```bash
bun run db:up            # docker compose up -d
bun run db:migrate       # apply Drizzle CLI migrations (local `.env`)
bun run db:migrate:prod  # same against `apps/api/.env.production`
bun run db:init:prod     # seed reference data on production Neon
bun run db:init          # seed currencies, countries, providers, institutions, rates
bun run db:studio        # drizzle-kit studio
bun run db:studio:prod   # studio against production Neon
bun run db:reset         # wipe the volume, migrate, re-seed
bun run db:down          # docker compose down (data kept)
bun run auth:generate    # regenerate Better Auth tables in src/db/schema/auth.ts
bun run db:generate      # create a new migration from schema changes
```

These are also defined on `@guilders/api` (`apps/api/package.json`).

**Never write or edit SQL migrations by hand.** The only allowed path is the Drizzle CLI:

1. Change schema in `apps/api/src/db/schema/` (or run `bun run auth:generate` after Better Auth plugin/config changes).
2. Review `auth.ts` after `auth:generate` — restore app-specific columns (`currency`, `timeFormat`, `stripeCustomerId`) and the `subscription` table if the CLI dropped them (it skips Stripe when Stripe env vars are unset).
3. `bun run db:generate` — drizzle-kit writes `apps/api/drizzle/<timestamp>_<name>/migration.sql`.
4. `bun run db:migrate` to apply locally. Production: `bun run db:migrate:prod` (loads `apps/api/.env.production`).

Do not add files under `apps/api/drizzle/` yourself. Do not paste SQL into new migration folders. If a generate step is wrong, fix the TypeScript schema and generate again.

Production database is Neon (`DATABASE_URL`). Auth is Better Auth with the Drizzle adapter — there is no Supabase client, RLS, or `packages/database`.

## API Endpoints

All routes live under `/api` (see `apps/api/src/routes/`).

### Financial Data

| Method   | Path                           | Purpose                                  |
| -------- | ------------------------------ | ---------------------------------------- |
| `GET`    | `/api/account`                 | List all user accounts                   |
| `POST`   | `/api/account`                 | Create manual account                    |
| `GET`    | `/api/account/:id`             | Get account by ID                        |
| `PUT`    | `/api/account/:id`             | Update account                           |
| `DELETE` | `/api/account/:id`             | Delete account                           |
| `GET`    | `/api/transaction`             | List transactions (date desc)            |
| `POST`   | `/api/transaction`             | Create transaction                       |
| `GET`    | `/api/transaction/search`      | Filtered page plus totals                |
| `PATCH`  | `/api/transaction/bulk`        | Edit several transactions                |
| `POST`   | `/api/transaction/import`      | Import statement rows, skip duplicates   |
| `POST`   | `/api/transaction/enrich`      | Re-run enrichment                        |
| `GET`    | `/api/insights/cash-flow`      | Income and spending for a period         |
| `GET`    | `/api/insights/spending-pace`  | Spending by day against last month       |
| `GET`    | `/api/insights/months`         | Last 12 months of matching transactions  |
| `GET`    | `/api/insights/budgets`        | Budgets, and spending outside them       |
| `PUT`    | `/api/insights/budgets`        | Set or remove monthly budgets            |
| `GET`    | `/api/insights/recurring`      | Detected bills, subscriptions, income    |
| `PUT`    | `/api/insights/recurring`      | Confirm or dismiss one or more of them   |
| `POST`   | `/api/insights/recurring`      | Say that a payment repeats, or is coming |
| `PATCH`  | `/api/insights/recurring/:id`  | Change one the user added                |
| `GET`    | `/api/insights/review-count`   | Transactions needing a category          |
| `GET`    | `/api/account/:id/transaction` | Transactions for one account             |
| `GET`    | `/api/account/:id/performance` | What a holding or portfolio earned       |
| `*`      | `/api/account/:id/trade`       | Trades of a holding                      |
| `*`      | `/api/account/:id/valuation`   | What a home or car was worth             |
| `GET`    | `/api/category`                | List categories                          |
| `POST`   | `/api/category`                | Create category                          |
| `GET`    | `/api/tag`                     | List tags                                |
| `POST`   | `/api/tag`                     | Create tag                               |
| `DELETE` | `/api/tag/:id`                 | Delete tag                               |
| `GET`    | `/api/rule`                    | Rules in order, with what each filed     |
| `GET`    | `/api/rule/overview`           | What decides categories, and suggestions |
| `POST`   | `/api/rule`                    | Create rule                              |
| `PUT`    | `/api/rule/:id`                | Update rule, or switch it off            |
| `PUT`    | `/api/rule/order`              | Reorder rules                            |
| `DELETE` | `/api/rule/:id`                | Delete rule                              |
| `POST`   | `/api/rule/preview`            | What a rule would change                 |
| `GET`    | `/api/rule/matching/:id`       | Rules that fit one transaction           |
| `POST`   | `/api/rule/apply`              | Ask the rules again                      |
| `GET`    | `/api/geo`                     | Detect country from CF edge              |
| `PUT`    | `/api/push-token`              | Send notifications to a phone            |
| `DELETE` | `/api/push-token`              | Stop sending them to it                  |

### Connections & Providers

| Method | Path                                   | Purpose                      |
| ------ | -------------------------------------- | ---------------------------- |
| `GET`  | `/api/provider`                        | List providers               |
| `GET`  | `/api/institution`                     | List institutions            |
| `GET`  | `/api/provider-connection`             | List provider connections    |
| `GET`  | `/api/institution-connection`          | List institution connections |
| `POST` | `/api/institution-connection/:id/sync` | Update one connection now    |
| `*`    | `/api/connections`                     | Connection management        |

### Market

| Method | Path                               | Purpose                            |
| ------ | ---------------------------------- | ---------------------------------- |
| `GET`  | `/api/market/search`               | Stocks, funds and coins            |
| `GET`  | `/api/market/quote`                | Today's price                      |
| `GET`  | `/api/market/wallet`               | What a public crypto address holds |
| `GET`  | `/api/market/house-prices`         | Dutch house price index on a day   |
| `GET`  | `/api/market/house-prices/regions` | Regions with an index              |

### Other

| Path            | Purpose                                   |
| --------------- | ----------------------------------------- |
| `/api/auth/*`   | Better Auth handlers                      |
| `/api/chat`     | AI financial advisor (streaming)          |
| `/api/currency` | Currency list                             |
| `/api/rate`     | Exchange rates                            |
| `/api/country`  | Country list                              |
| `/mcp`          | MCP server endpoint (OAuth-authenticated) |
| `/callback/*`   | Provider OAuth callbacks                  |
| `/oauth/*`      | OAuth consent / sign-in pages             |

### OpenAPI

The API self-documents via `hono-openapi` + Scalar (`/openapi` and `/openapi/json`). Auth uses either:

- `x-api-key` header (API key)
- `Authorization: Bearer <token>` (JWT)
- Session cookie (web)

## Authentication

Handled by Better Auth (`apps/api/src/lib/auth.tsx`).

**Supported methods:** email/password, passkeys (WebAuthn), API keys, two-factor authentication, OAuth.

**Plugins:** `@better-auth/infra` `dash()` (hosted admin dashboard + activity tracking), `@better-auth/mcp`, `@better-auth/passkey`, `@better-auth/stripe`, `@better-auth/expo`.

The dashboard auth client (`apps/dashboard/src/lib/auth-client.ts`) includes `dashClient()` from `@better-auth/infra/client`. Set `BETTER_AUTH_API_KEY` to connect `dash()` to Better Auth Infrastructure.

The auth middleware at `apps/api/src/middleware/auth.ts` is a Hono `requireAuth` middleware that protects routes.

## AI Features

Chat is paused (see Overview), so the endpoint answers 403 and the dashboard has no chat UI. MCP is the way to use an assistant.

- **Chat endpoint** (`apps/api/src/routes/chat/`): streams responses via Vercel AI SDK through the Workers `AI` binding (`gateway: { id: "guilders-ai-gateway" }`). No AI Gateway token.
- **Financial context** (`apps/api/src/routes/chat/utils.ts`): injects accounts, transactions, and categories into the system prompt.

## Transaction enrichment

`apps/api/src/lib/enrichment/` runs after every import and sync, and when a transaction is added by hand without a category (`createTransaction`, for the API and MCP alike). `run.ts` drives it: `parse-description.ts` reads bank text, `known-merchants.ts` holds merchants and keywords, `merchant-name.ts` derives names, `classify.ts` finds transfers and refunds, `recurring.ts` finds repeating payments.

- The newest choice for a shop counts, and the rest of its spending follows at once (`lib/follow-choice.ts`, the same thing enrichment does later). `exception` is a choice for one payment, which teaches nothing. A change that isn't about the category keeps `reviewed_at`, or an old choice would become the newest.
- Category order: the user's own choice, rules, earlier choices for the merchant, `known-merchants.ts`, `brands.json`, keywords, earlier guesses for the merchant, and last the model. A guess never counts as a choice, or one wrong guess would confirm itself.
- `brands.json` (categories) and `brand-sites.json` (websites, for logos) are generated by `scripts/categories/build.ts` from the name-suggestion-index and Wikidata (`fetch-sites.ts`). Don't edit them by hand, and keep their licence file next to them. Add companies that are missing to `online-brands.ts` and `online-sites.ts`.
- `ask-model.ts` is the only step that leaves the database. A queue job asks Cloudflare's Clef 2 (`AI` binding) about shops nothing else knew. Send it names only: never amounts, descriptions or people (`personal-name.ts`). Below 50% sure it fills in nothing, and every name is asked once. `AI_CATEGORIES=off` switches it off.
- `tidy-name.ts` turns a bank's spelling into the name people know (".Uber.Com" is Uber) and `tidy-merchants.ts` merges the spellings at the start of every run. It leaves names the user typed, merchants with their own logo and reviewed transactions alone. Tidying twice must change nothing more.
- Recurring payments are worked out on read. `followPlan` first gives payments to what the user said repeats (`recurring_plan`, key `plan:<id>`), and `detectRecurring` gets the rest, so nothing shows twice. A stopped plan keeps its payments, or they would be detected again. Changes go through `lib/recurring-plans.ts`.
- Text that says wages or dividend beats the shop it comes from: an employer can be a travel site.
- Never change a reviewed transaction. Running it twice must change nothing the second time (tested).
- Rules are a step of `run.ts`, not something applied once. `match-rules.ts` decides what fits and `lib/rules.ts` is the one place that saves, previews and reorders them, for the API and MCP alike. Every run asks every rule again, so a rule's category (`rule_id`), name (`merchant_by_rule`, `merchant_before_rule`) and tags (`transaction_tag.by_rule`) follow the rule when it changes and go back when it is deleted (tested). Rules see the merchant a payment has by itself, never a name a rule gave it. A category of `Transfers` from a rule makes it a transfer.
- The model never sees or overwrites what a rule filed. What a rule lets go of has no `category_source` again, so the model is asked.
- Budgets are `monthly_budget` on a category, so they are the same every month. `lib/budgets.ts` works out how a month stands: a budget covers its subcategories and one inside another counts once, recurring payments that are still to come are `upcoming`, and `usual` is the median of the six full months before.
- Totals come from `lib/transaction-query.ts`. Transfers are never income or spending, and refunds lower spending. Don't add up amounts in the client.

## Mobile app

`apps/mobile` is the iOS and Android app: Money, Spending and Activity pages, an add button that opens a keypad, and Settings as a sheet. It reads and writes through the same API as the dashboard. Importing statements, rules, connecting a bank and MCP stay on the web.

- `src/lib/queries/` and helpers such as `date-range.ts`, `budgets.ts` and `recurring.ts` are copies of the dashboard's. Change both when one changes.
- Hermes has no `toSorted`, `findLast`, `Map.groupBy` or `Intl.RelativeTimeFormat`; `src/lib/polyfills.ts` adds the first three and is imported first.
- The look lives in `components/plain/`: one large figure per page, one graphic, plain rows, no cards. `theme.ts` has all the colours (one green in the light, off-white in the dark; only logos bring their own) and the Instrument Sans font. Pages draw their own top instead of a native header. The sheets (payment, category, review, settings) still use the older native style from `components/ui.tsx`.
- `components/plain/tab-bar.tsx` is our own bar over native tabs whose bar is hidden. Anything that floats asks `useFloatBottom()` where it can sit.
- Every amount goes through `components/money.tsx`, so "hide amounts" hides them all.
- Native controls (`@expo/ui`) are told the app's light or dark scheme, or they follow the system's and become unreadable.
- Notifications go through Expo's push service (`lib/push.ts`, no key of ours). A sync that brings in payments sends one message per device: the payment itself, or how many there are. The first sync of a connection says nothing. The phone registers its token with `PUT /api/push-token` from Settings, and again when "hide amounts" changes, since a hidden amount stays off the lock screen. Real delivery needs an EAS project id in `app.json` and push credentials at Expo.
- Sign-in is Better Auth's Expo plugin: the cookie is kept in SecureStore, and `guilders://` is in `trustedOrigins`.
- `.env` holds `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_DASHBOARD_URL`. Restart Metro with `--clear` after changing it.
- Run it with `bun run ios` or `bun run android` in `apps/mobile` (a development build, not Expo Go), with the API on `:3000`. Android needs `adb reverse tcp:3000 tcp:3000`.

## Market prices

An account with a `ticker` and `units` is worth `units × price`. `lib/holdings.ts` does all of it: `pricedValue`, parent totals (`refreshParentValue`) and the hourly refresh.

- `lib/market.ts`: Yahoo Finance's public endpoints for stocks, funds and coins, with a short cache. Unofficial, so every caller copes with `null`.
- `lib/house-prices.ts`: Statistics Netherlands table 85792ENG. Symbols look like `CBS:PV26`, units are `value / index`.
- `lib/wallets.ts`: balances of public addresses from free nodes. The account's `provider_account_id` is `wallet:<chain>:<address>`.
- The tests mock `fetch`; never call these services from a test.

## MCP Server

Endpoint: `/mcp` (OAuth-authenticated via Better Auth as OAuth provider).

**Tools:** `get_accounts`, `get_transactions`, `search_transactions`, `get_cash_flow`, `get_recurring`, `get_budgets`, `get_categories`, `get_tags`, `get_rules`, `get_merchants`, `get_documents`, `get_document_file`, `get_balance_history`, `get_exchange_rates`, `get_institutions`, `search_symbols`, `get_performance`, `create_trade`, `delete_trade`, `create_recurring`, `stop_recurring`, plus create/update/delete for accounts, transactions, categories, merchants, tags, and rules (`apply_rule`, `preview_rule`; a rule is saved with one call and applies at once).

Implementation: `apps/api/src/mcp/`

Protocol is **2026-07-28 only** (`legacy: "reject"`). Local testing: MCP Inspector CLI under Local verification below.

## Provider Integrations

Providers implement the `IProvider` interface (`apps/api/src/providers/types.ts`):

```
getInstitutions, registerUser, deregisterUser,
connect, reconnect, refreshConnection,
getAccounts, getTransactions
```

**Current providers:** EnableBanking (`apps/api/src/providers/enablebanking/`, the user's own app id and private key), Trading212 (`apps/api/src/providers/trading212/`, API key and secret), SnapTrade (`apps/api/src/providers/snaptrade/`), Teller (`apps/api/src/providers/teller/`), LunchFlow (`apps/api/src/providers/lunchflow/`, personal API key from Settings → Connections).

Keys are saved with `sealSecret` from `lib/secrets.ts` (encrypted with `BETTER_AUTH_SECRET`) and read with `openSecret`. Never return `secret` from a route; `has_key` is enough.

The provider interface is designed so developers can add their own integrations — build a custom bank scraper, crypto exchange connector, or anything else that implements `IProvider`, and push data into Guilders via the API.

## Money changes

- Every change to a transaction or account goes through `lib/transactions.ts` and `lib/accounts.ts`, for the API, MCP and imports alike. They change the balance in the same database transaction. Don't write to those tables from a route.
- `lib/balances.ts` writes down one balance per account per day. `stated` ones come from the user and are never overwritten.
- `lib/transfers.ts` links transfers. A bank payment is unique by account and `provider_transaction_id`.
- A problem the user should read is a `ServiceError` or `ProviderError`. Anything else becomes a general message, so no SQL gets out.

## Background Jobs

| Schedule | Job                                                      | Location                                   |
| -------- | -------------------------------------------------------- | ------------------------------------------ |
| Hourly   | Sync exchange rates                                      | `apps/api/src/cron/`                       |
| Hourly   | Wallets and prices                                       | `apps/api/src/cron/sync-prices.ts`         |
| Daily    | Sync institution data                                    | `apps/api/src/cron/`                       |
| Queue    | One sync per connection, `sync_status` on the connection | `apps/api/src/lib/sync-jobs.ts`            |
| Queue    | Ask the model about unknown shops                        | `apps/api/src/lib/enrichment/ask-model.ts` |
| Queue    | Process webhook events                                   | `apps/api/src/queues/webhook-events.ts`    |

Queue: `guilders-webhook-events` (Cloudflare Queues, max batch 10, 5 retries, DLQ).

## Implementation Notes for Agents

0. **Ignore `apps/mobile`** unless the user explicitly asks to work on it (env, features, bugs, deploys). Do not update mobile clients, Expo env, or mobile docs as part of API/dashboard work.
1. **Accounts are the primary entity** — fetch accounts for the home view, not institution connections.
2. **Transactions belong to accounts** — always show which account a transaction belongs to.
3. **Synced vs manual** — check `institution_connection_id` to determine if an account is synced.
4. **Use the Better Auth client** for all requests; it handles authentication automatically.
5. **Currency handling** — accounts have their own currency; consider conversion for net-worth totals.
6. **Hono RPC** — the dashboard uses `hc<App>()` from `hono/client` for end-to-end type-safe API calls (`api.account.$get()`, `api.account[":id"].$get({ param })`).
7. **React 19 compiler** — the dashboard turns it on with `viteReact({ compiler: true })`; avoid manual `useMemo`/`useCallback` where the compiler handles it.
8. **Formatting** — ALWAYS run `bun format` after making any code changes to ensure the codebase remains consistently formatted.
9. **Schema changes** — only via Drizzle CLI (`bun run db:generate`). Never hand-write migration SQL. After Better Auth plugin changes, run `bun run auth:generate` first, then `db:generate`.

### Local verification (agents)

Local services: website `http://localhost:3001`, API `http://localhost:3000`, dashboard `http://localhost:3002`, docs `http://localhost:3003`, email previews `http://localhost:3004`, Metro for the mobile app `http://localhost:8081`. `bun run dev` in the root starts Postgres and all of them, each line of output named after its app. The first time, run `bun run db:up`, then `bun run db:migrate && bun run db:init`.

**Database.** Prefer `bun run db:query -- "SELECT id, email FROM \"user\" LIMIT 10"` (runs `psql` in `guilders-postgres`). `bun run db:studio` opens Drizzle Studio. Do not guess connection strings — local is `postgresql://postgres:postgres@localhost:5433/guilders` (host 5433 so it does not collide with other local Postgres).

**Email and magic links.** Leave the `EMAIL` binding local (no `remote: true`). No mailbox setup. Wrangler logs `[wrangler:info] send_email` and writes HTML/text under `apps/api/.wrangler/tmp/email/` — open that file and use the reset/verify URL. Production: Gmail MCP.

**Wrangler.** `apps/api` `bun run dev` needs Wrangler 4.131+. The `AI` binding must stay `"remote": true` (Workers AI has no local simulator). `scripts/dev.ts` checks the login first and starts with `--local` and `AI_CATEGORIES:off` when the account has no Workers AI, so the app runs without Cloudflare. 4.71 fails to create that preview session.

**Provider callbacks.** Banks cannot reach `localhost:3000`. Run `cd apps/api && bun run tunnel` so `https://local-dev.guilders.app` forwards to Wrangler. Only `/callback/` gets through; everything else answers 404. Set `DEV_TUNNEL_URL` and dashboard `VITE_DEV_TUNNEL_URL` to that origin. Do not put Cloudflare Access on this hostname.

**Known local user.** After the API is up: `bun run agent:user` creates `agent@guilders.test` / `agent-agent-agent`. Sign-up does not require email verification.

**MCP Inspector.** Use the CLI against a running API (`:3000`) and dashboard (`:3002`). Pin `protocolEra` to `modern` — Inspector defaults to legacy `initialize` (`2025-11-25`), which `/mcp` rejects with `-32022`. Prefer the CLI over the web UI: Better Auth DCR accepts Inspector’s loopback callback only for `application_type: native` (CLI), not web.

```bash
cat > /tmp/guilders-mcp-inspector.json <<'EOF'
{
  "mcpServers": {
    "guilders": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "protocolEra": "modern"
    }
  }
}
EOF

npx @modelcontextprotocol/inspector --cli \
  --config /tmp/guilders-mcp-inspector.json \
  --server guilders \
  --method tools/list --format json
```

First run opens OAuth; sign in as `agent@guilders.test` / `agent-agent-agent` and allow access. Later runs reuse the stored token. Call a tool with `--method tools/call --tool-name get_accounts`.

### Common Patterns

**Fetch dashboard data:**

```typescript
const accounts = await fetch("/api/account").then((r) => r.json());
const totalValue = accounts.reduce(
  (sum, a) => sum + (a.type === "liability" ? -1 : 1) * Number(a.value),
  0,
);
const transactions = await fetch("/api/transaction?limit=20").then((r) => r.json());
```

**Create manual account:**

```typescript
POST /api/account
{
  "name": "Emergency Cash",
  "type": "asset",
  "subtype": "depository",
  "value": "5000",
  "currency": "USD"
}
```

**Create manual transaction:**

```typescript
POST /api/transaction
{
  "account_id": 123,
  "amount": "-150.00",
  "currency": "USD",
  "timestamp": "2026-02-19T00:00:00.000Z",
  "description": "Grocery shopping",
  "category_id": 1
}
```

## Environment Variables

- **Backend / scripts:** Use `process.env` for environment variables (API, db scripts, CLI scripts). This avoids having to determine whether code is used indirectly by scripts (e.g. db code used by `drizzle.config.ts` or migrations).
- **Frontend:** For dashboard (and other frontend) code that needs env vars, **t3 env is preferred** (`@t3-oss/env-nextjs` or equivalent t3 env setup). You can use `process.env` as well, but t3 env gives validated, typed access and makes which variables are exposed to the client explicit.

**API:** One local file: `apps/api/.env` (see `.env.example`). Wrangler 4 loads `.env` into the Worker during `wrangler dev`. Bun scripts use `--env-file=.env`. Production CLI (`db:migrate:prod`, `db:studio:prod`) loads `apps/api/.env.production`. **Do not create `.dev.vars`** — if it exists, Wrangler ignores `.env`. Production Worker secrets live in Cloudflare. Prefer `wrangler secret put NAME` for one-off keys. Do not use `wrangler secret bulk` — it deploys the current working tree. Types in `apps/api/worker-configuration.d.ts`.

| Group           | Variables                                                                                                                                           |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Database**    | `DATABASE_URL` (local Docker Postgres or Neon). Workers use the Neon HTTP driver when the host is `*.neon.tech`; local Docker uses `node-postgres`. |
| **URLs**        | `BACKEND_URL`, `DASHBOARD_URL`                                                                                                                      |
| **Secrets**     | `GUILDERS_SECRET` (provider state verification), `BETTER_AUTH_SECRET`, `BETTER_AUTH_API_KEY` (optional, Better Auth Infrastructure dash)            |
| **Payments**    | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRO_PRICE_ID`, `PRO_FEATURES_FREE_FOR_ALL` (optional; `true` unlocks Pro for all)             |
| **Email**       | None (Workers `EMAIL` binding — Cloudflare Email Sending). From: `noreply@guilders.app`                                                             |
| **Cloudflare**  | None in the Worker. `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` are GitHub Actions secrets for deploy. R2 is `USER_BUCKET`.                    |
| **Bindings**    | `AI` (Workers AI), `EMAIL` (send_email), `USER_BUCKET` (R2), `WEBHOOK_QUEUE` (Queue)                                                                |
| **Enrichment**  | `AI_CATEGORIES` (optional; `off` never asks the model)                                                                                              |
| **Dev tunnels** | `DEV_TUNNEL_URL` (optional; Cloudflare Tunnel `local-dev` → `https://local-dev.guilders.app`)                                                       |
| **SnapTrade**   | `SNAPTRADE_CLIENT_ID`, `SNAPTRADE_CLIENT_SECRET`                                                                                                    |
| **Teller**      | `TELLER_APPLICATION_ID`, `TELLER_PRIVATE_KEY`, `TELLER_ENVIRONMENT`, `TELLER_WEBHOOK_SECRET`                                                        |
| **Own keys**    | EnableBanking and Trading212: per user on Settings → Connections, nothing in the environment.                                                       |
| **LunchFlow**   | Per-user personal API key on Settings → Connections (`provider_connection.secret`). `LUNCHFLOW_API_KEY` is optional local reference only.           |
