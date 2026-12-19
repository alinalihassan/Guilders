import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createDb } from "../../src/lib/db";
import { askModelForCategories, queueCategories } from "../../src/lib/enrichment/ask-model";
import type { CategoriesEvent } from "../../src/queues/types";
import { env } from "../__mocks__/cloudflare-workers";
import { authedFetch, createTestUserWithAccount, resetTestDb, uniqueTestEmail } from "../helpers";

type Input = {
  state: { names: string[] };
  questions: Record<string, { criteria: Record<string, string | null> }>;
};
type Item = {
  id: number;
  description: string;
  category_id: number | null;
  category_source: string | null;
};

const ROWS = [
  { date: "2026-01-02", amount: -20, description: "Lidl 1523" },
  { date: "2026-01-03", amount: -6, description: "Zorblat 1523 AMSTERDAM, NL" },
  { date: "2026-01-04", amount: -7, description: "Zorblat 1600 AMSTERDAM, NL" },
  { date: "2026-01-05", amount: -9, description: "Quibblex" },
  { date: "2026-01-06", amount: -50, description: "Jan de Vries" },
  {
    date: "2026-01-07",
    amount: -5,
    description: "Tikkie ID 0012, Mystery evening, Van J Doe, NL00BANK0123456789",
  },
  { date: "2026-01-07", amount: -11, description: "Wibblor 00998877665" },
  { date: "2026-01-08", amount: 80, description: "Flumox" },
];

describe("Asking the model for categories", () => {
  let token: string;
  let userId: string;
  let categories: { id: number; name: string }[];

  const idOf = (name: string) => categories.find((item) => item.name === name)!.id;
  const rows = async () => {
    const res = await authedFetch("/api/transaction/search?limit=200", token);
    return ((await res.json()) as { items: Item[] }).items;
  };
  const row = async (start: string) =>
    (await rows()).find((item) => item.description.startsWith(start))!;
  const answerWith = (answer: (name: string) => [string, number]) =>
    vi.spyOn(env.AI, "run").mockImplementation((async (_model: string, input: Input) => ({
      answers: Object.fromEntries(
        input.state.names.map((name, index) => {
          const [choice, sure] = answer(name);
          return [`n${index}`, { choice, probabilities: { [choice]: sure } }];
        }),
      ),
    })) as never);
  const sent = (spy: ReturnType<typeof answerWith>) =>
    spy.mock.calls.map((call) => (call as unknown as [string, Input])[1]);

  beforeAll(async () => {
    const mine = await createTestUserWithAccount({
      email: uniqueTestEmail("model"),
      account: { name: "Everyday" },
    });
    ({ token } = mine);
    categories = (await (await authedFetch("/api/category", token)).json()) as typeof categories;
    const send = vi.spyOn(env.WEBHOOK_QUEUE, "send");
    await authedFetch("/api/transaction/import", token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account_id: mine.accountId, rows: ROWS }),
    });
    expect(send).toHaveBeenCalledOnce();
    const [event] = send.mock.calls[0] as unknown as [CategoriesEvent];
    expect(event.source).toBe("categories");
    ({ userId } = event.payload);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  afterAll(resetTestDb);

  it("does nothing when it is switched off", async () => {
    vi.stubEnv("AI_CATEGORIES", "off");
    const spy = answerWith(() => ["Groceries", 1]);
    expect(await askModelForCategories(createDb(), userId)).toBe(0);
    expect(spy).not.toHaveBeenCalled();
  });

  it("does nothing without the AI binding", async () => {
    const { AI } = env;
    Object.assign(env, { AI: undefined });
    const send = vi.spyOn(env.WEBHOOK_QUEUE, "send");
    try {
      expect(await askModelForCategories(createDb(), userId)).toBe(0);
      await queueCategories(userId);
      expect(send).not.toHaveBeenCalled();
    } finally {
      Object.assign(env, { AI });
    }
  });

  it("leaves everything as it was when the model fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(env.AI, "run").mockRejectedValue(new Error("No allowance left"));
    expect(await askModelForCategories(createDb(), userId)).toBe(0);
    expect((await row("Zorblat")).category_source).not.toBe("ai");
  });

  it("sends shop names only, and fills in what it is sure of", async () => {
    const spy = answerWith((name) =>
      name === "Zorblat" ? ["Entertainment", 0.8] : ["Shopping", 0.3],
    );
    expect(await askModelForCategories(createDb(), userId)).toBe(2);
    const inputs = sent(spy);
    expect(inputs.flatMap((input) => input.state.names).toSorted()).toEqual([
      "Quibblex",
      "Wibblor",
      "Zorblat",
    ]);
    const text = JSON.stringify(inputs);
    for (const secret of [
      "Vries",
      "Mystery",
      "Doe",
      "NL00",
      "AMSTERDAM",
      "1523",
      "99887",
      "Flumox",
    ]) {
      expect(text).not.toContain(secret);
    }
    const options = Object.keys(inputs[0]!.questions.n0!.criteria);
    expect(options).toContain("Groceries");
    expect(options).not.toContain("Salary");
    expect(options).not.toContain("Other Expenses");

    expect(await row("Zorblat")).toMatchObject({
      category_id: idOf("Entertainment"),
      category_source: "ai",
    });
    expect((await row("Quibblex")).category_id).not.toBe(idOf("Shopping"));
    expect((await row("Lidl")).category_id).toBe(idOf("Groceries"));
  });

  it("asks about a name once, and stays as it is on the next run", async () => {
    const before = await rows();
    const spy = answerWith(() => ["Shopping", 1]);
    expect(await askModelForCategories(createDb(), userId)).toBe(0);
    expect(spy).not.toHaveBeenCalled();
    const again = await authedFetch("/api/transaction/enrich", token, { method: "POST" });
    expect(((await again.json()) as { updated: number }).updated).toBe(0);
    expect(await rows()).toEqual(before);
  });
});
