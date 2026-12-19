<p align="center">
  <img src="apps/docs/public/assets/logo/logo_filled_rounded.png" alt="Guilders" width="80" height="80" />
</p>

<h1 align="center">Guilders</h1>

<p align="center">
  <a href="https://github.com/alinalihassan/Guilders/blob/main/package.json"><img src="https://badgen.net/badge/version/0.1.0/blue" alt="Version" /></a>
  <a href="https://github.com/alinalihassan/Guilders/blob/main/LICENSE"><img src="https://badgen.net/github/license/alinalihassan/Guilders" alt="License" /></a>
</p>

<p align="center">
  Open-source, self-hostable personal finance platform.<br/>
  Track everything — bank accounts, investments, crypto, property — in one place.
</p>

<p align="center">
  <a href="https://guilders.app">Website</a> ·
  <a href="https://dashboard.guilders.app">Dashboard</a> ·
  <a href="https://docs.guilders.app">Docs</a> ·
  <a href="https://guilders.app/openapi">API</a>
</p>

---

<p align="center">
  <img src="assets/dashboard-preview.png" alt="Guilders Dashboard" width="1024" />
</p>

> [!WARNING]
> This project is very early in the development phase. Updates may not be backward compatible with previous versions, and you may not be able to migrate your data.
>
> **Focus and polish:** The most polished parts are the **API** and **Dashboard**, followed by **Website** and **Docs**. The **mobile app** is not currently in focus and may be rebuilt from scratch.

## About

Guilders gives you a complete picture of your finances — bank accounts, investments, crypto, property, and more — in a single dashboard. It's fully open-source, privacy-first, and built for Europe and other markets where personal finance tools are limited. Import the statements your bank exports and Guilders works out merchants, categories, transfers and recurring bills. Add manual accounts for anything else, or build your own integrations with the open API and MCP support.

Use the hosted version at [guilders.app](https://guilders.app) or self-host the entire stack. See [docs.guilders.app](https://docs.guilders.app) for the full documentation.

## Features

- **Unified net worth** — Assets and liabilities across bank accounts, brokerages, crypto wallets, property, vehicles, credit cards, and loans
- **Statement import** — Drop in the CSV your bank exports. Columns are recognised and transactions you already have are skipped
- **Automatic enrichment** — Merchants, categories, transfers between your own accounts and refunds are worked out for you. Correct one and similar payments follow
- **Bills and subscriptions** — Repeating payments are found in your history, with the next date and the monthly total
- **Spending analysis** — Where money comes from and goes, by month, category and merchant, and day by day against last month
- **Monthly budgets** — Start from what you usually spend, and see what is left after the bills still to come
- **Free bank and broker connections** — European banks through your own free [Enable Banking](https://enablebanking.com) app, and Trading 212 with an API key from its app. [Lunch Flow](https://lunchflow.app), a paid service, works with your own key too
- **Investment performance** — Write down what you bought and sold, or let Trading 212 do it, and see what you earned
- **Market prices** — Add a stock, fund or coin by name, ticker or ISIN and its value is updated every hour
- **Crypto wallets** — Paste a public Bitcoin, Ethereum or Solana address and its balance is followed
- **Dutch house prices** — A home can follow the official price index of its province or city, or the values you write down yourself
- **Manual accounts** — Track anything that doesn't have an API: cash, collectibles, real estate
- **Categories, tags and rules** — Nested categories you can change, and rules that sort new transactions your way
- **Multi-currency** — Over 150 currencies, with exchange rates that update by themselves
- **MCP server** — Let AI agents (Claude, Cursor, etc.) access or make changes to your financial data
- **Open API** — Full REST API with OpenAPI docs, API key auth, and end-to-end type safety

> [!NOTE]
> **Paused for now:** SnapTrade and Teller connections, the built-in AI chat and paid plans. They need commercial contracts, and Guilders has no company behind it. The code is still here: see `apps/api/src/lib/features.ts` if you self-host with your own contracts.

## Getting Started

### Prerequisites

- [Bun](https://bun.sh) >= 1.4.5
- [PostgreSQL](https://www.postgresql.org/) (or a [Neon](https://neon.tech) database)

### Setup

```bash
git clone https://github.com/alinalihassan/Guilders.git
cd Guilders
bun install

cp apps/api/.env.example apps/api/.env
cp apps/dashboard/.env.example apps/dashboard/.env
# Give GUILDERS_SECRET and BETTER_AUTH_SECRET in apps/api/.env a long random value,
# for example from `openssl rand -base64 32`. Do not create .dev.vars.

# Optional: start local Postgres (matches the default DATABASE_URL)
bun run db:up

# Create the tables and fill in currencies, countries and providers
bun run db:migrate && bun run db:init
```

### Run locally

```bash
# Everything at once: Postgres, API, dashboard, website, docs, email previews and Metro
bun run dev
```

Or one at a time:

```bash
# API → http://localhost:3000
cd apps/api && bun run dev

# Dashboard → http://localhost:3002
cd apps/dashboard && bun run dev

# Docs → http://localhost:3003
cd apps/docs && bun run dev

# Mobile: a development build, not Expo Go
cd apps/mobile && bun run ios   # or: bun run android
```

## API

The API is fully documented via OpenAPI and supports two authentication methods:

| Method       | Header                          | Use case                                 |
| ------------ | ------------------------------- | ---------------------------------------- |
| Bearer token | `Authorization: Bearer <token>` | Dashboard and mobile app                 |
| API key      | `x-api-key: <key>`              | Scripts, integrations, third-party tools |

Generate an API key from the dashboard settings and start making requests:

```bash
curl https://guilders.app/api/account \
  -H "x-api-key: your-api-key"
```

Full reference and more examples at [docs.guilders.app](https://docs.guilders.app) · [OpenAPI](https://guilders.app/openapi).

## MCP (Model Context Protocol)

Guilders exposes an MCP server so AI agents can access your financial data with your permission. Use it from Claude, Cursor, or any MCP-compatible client.

**Endpoint:** `https://guilders.app/mcp`

Authenticates via OAuth — your AI agent requests access and you approve it through the dashboard. [How to connect one](https://docs.guilders.app/assistants).

## Build Your Own Integrations

The open API means you can extend Guilders however you like:

- **Custom bank scrapers** — Push accounts and transactions on a schedule
- **Other coins and exchanges** — Read balances from anywhere and post them via the API

If your bank or broker isn't supported, build a connector that calls the Guilders API to keep your data up to date. See [docs.guilders.app](https://docs.guilders.app) for guides.

## Contributing

Contributions are welcome: bug fixes, provider integrations, features, and docs.

## License

See [`LICENSE`](LICENSE) for details.
