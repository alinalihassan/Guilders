import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { currency } from "../../src/db/schema/currencies";
import { provider } from "../../src/db/schema/providers";
import { createDb } from "../../src/lib/db";
import { connectLunchFlow } from "../../src/providers/lunchflow/connect";
import { resetTestDb, signUpTestUser, uniqueTestEmail } from "../helpers";

let balance: () => Response;
const realFetch = globalThis.fetch;
const service = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (!url.hostname.includes("lunchflow")) return realFetch(input, init);
  if (url.pathname.endsWith("/balance")) return balance();
  if (url.pathname.endsWith("/transactions")) return Response.json({ transactions: [] });
  return Response.json({
    accounts: [{ id: 1, name: "Checking", institution_name: "A Bank", currency: "EUR" }],
  });
});

describe("Lunch Flow", () => {
  let userId: string;

  beforeAll(async () => {
    await resetTestDb();
    ({ userId } = await signUpTestUser(uniqueTestEmail("lunchflow")));
    const db = createDb();
    await db
      .insert(currency)
      .values([
        { code: "EUR", name: "Euro" },
        { code: "USD", name: "US Dollar" },
      ])
      .onConflictDoNothing();
    await db
      .insert(provider)
      .values({ id: 4, name: "LunchFlow", logo_url: "https://example.com/logo.png" })
      .onConflictDoNothing();
    vi.stubGlobal("fetch", service);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the last balance when a new one can't be read", async () => {
    const connect = async () => {
      await connectLunchFlow({ userId, providerId: 4, apiKey: "key", fallbackLogoUrl: "" });
      const rows = await createDb().query.account.findMany({ where: { user_id: userId } });
      expect(rows).toHaveLength(1);
      return rows[0]!.value;
    };
    balance = () => Response.json({ balance: { amount: 250, currency: "EUR" } });
    expect(await connect()).toBe("250.0000");
    balance = () => new Response(null, { status: 500 });
    expect(await connect()).toBe("250.0000");
    balance = () => Response.json({ balance: { amount: 0, currency: "EUR" } });
    expect(await connect()).toBe("0.0000");
  });
});
