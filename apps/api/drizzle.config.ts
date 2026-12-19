import { defineConfig } from "drizzle-kit";

import { withVerifyFullSsl } from "./src/lib/database-url";

export default defineConfig({
  out: "./drizzle",
  schema: "./src/db/schema/*.ts",
  dialect: "postgresql",
  dbCredentials: process.env.DATABASE_URL
    ? { url: withVerifyFullSsl(process.env.DATABASE_URL) }
    : undefined,
});
