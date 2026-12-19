import { spawn, spawnSync } from "node:child_process";

/*
 * Workers AI can't run on your own computer, so `wrangler dev` calls Cloudflare for it and won't
 * start at all without a login. Here the app always starts, and uses the model when it can.
 */

const MODEL = "@cf/cloudflare/clef-2";
const args = process.argv.slice(2);

function whyNoModel(): string | null {
  if (process.env.AI_CATEGORIES?.trim().toLowerCase() === "off") return "AI_CATEGORIES is off";
  const { status, error } = spawnSync("wrangler", ["ai", "models", "schema", MODEL], {
    // Without a terminal it fails instead of opening a browser to sign in.
    stdio: "ignore",
    timeout: 15_000,
  });
  if (error) return `Cloudflare couldn't be checked (${error.message})`;
  return status === 0
    ? null
    : "no Cloudflare account with Workers AI was found. Run `bunx wrangler login` to use it, " +
        "and set CLOUDFLARE_ACCOUNT_ID if you have several accounts";
}

const reason = whyNoModel();
if (reason) console.log(`Starting without the category model: ${reason}.`);

const child = spawn(
  "wrangler",
  ["dev", ...(reason ? ["--local", "--var", "AI_CATEGORIES:off"] : []), ...args],
  { stdio: "inherit" },
);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
