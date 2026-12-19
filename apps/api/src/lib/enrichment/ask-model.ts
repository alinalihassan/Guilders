import { env } from "cloudflare:workers";
import { and, eq, inArray, isNull, lt, or } from "drizzle-orm";

import { account } from "../../db/schema/accounts";
import { user } from "../../db/schema/auth";
import { category } from "../../db/schema/categories";
import { merchant } from "../../db/schema/merchants";
import { transaction } from "../../db/schema/transactions";
import type { CategoriesEvent } from "../../queues/types";
import { maybeDefaultCategories } from "../categories";
import type { Database } from "../db";
import { merchantNameFrom } from "./merchant-name";
import { parseDescription } from "./parse-description";
import { looksPersonal } from "./personal-name";
import { enrichUserTransactions } from "./run";

/*
 * The last step, for shops that nothing else recognised. Clef is a model Cloudflare trained to
 * choose from a list: it says how likely each option is, so a doubtful answer can be left for the
 * user. It gets the shop's name and the names of the user's categories, and nothing else.
 */

const MODEL = "@cf/cloudflare/clef-2";
/** Above this, about one answer in fifty was wrong on 209 well-known European businesses. */
const SURE = 0.5;
/** The model takes up to 64 questions at once. */
const BATCH = 40;
const UPDATE_CHUNK = 1000;
const UNKNOWN = "Unknown";
const QUESTION =
  "What kind of business is this? It is the name of a shop or company on a bank statement, most likely in Europe.";

/** What the built-in categories are for. Ones the user made speak for themselves. */
const HINTS: Record<string, string> = {
  "Childcare & Education": "Schools, universities, courses, study debt, daycare",
  "Drinks & Dining": "Restaurants, cafes, bars, takeaway, bakeries with seating, food delivery",
  Entertainment: "Cinema, concerts, museums, attractions, games, lottery, event tickets",
  Financial: "Banks, bank fees, money transfer, loans, pay later",
  Fitness: "Gyms, sports clubs, swimming pools, climbing",
  "Gifts & Donations": "Charities, flowers sent as a gift, presents",
  Groceries: "Supermarkets, food shops, butchers, greengrocers, liquor stores",
  Healthcare: "Doctors, dentists, pharmacies, hospitals, opticians",
  Hobbies: "Craft, music, photo, book and game shops",
  Household: "DIY, furniture, garden, home goods, cleaning",
  Insurance: "Insurance companies, including health insurance",
  "Personal Care": "Hairdressers, beauty, drugstores, perfume",
  Pets: "Pet shops, vets",
  "Rent & Mortgage": "Landlords, housing associations, mortgages",
  Shopping: "Clothes, electronics, department stores, online shops",
  Subscriptions: "Software, streaming, news, web hosting, apps",
  Taxes: "Tax offices, councils, fines",
  Transport: "Public transport, fuel, parking, taxis, car or bike costs",
  Travel: "Airlines, hotels, holiday parks, travel booking",
  Utilities: "Energy, water, internet, mobile phone",
};
const DEFAULT_NAMES = new Set<string>(maybeDefaultCategories.map((item) => item.name));

type Answers = {
  answers?: Record<string, { choice?: string; probabilities?: Record<string, number> }>;
};

/** Without Workers AI in `wrangler.jsonc` there is no binding, and everything else still works. */
export function canAskModel(): boolean {
  return env.AI != null && process.env.AI_CATEGORIES?.trim().toLowerCase() !== "off";
}

/** Asks in the background, so an import or a sync doesn't wait for it. */
export async function queueCategories(userId: string): Promise<void> {
  if (!canAskModel()) return;
  try {
    await env.WEBHOOK_QUEUE.send({
      source: "categories",
      eventType: "ask",
      payload: { userId },
    } satisfies CategoriesEvent);
  } catch (error) {
    // The payments are in. Only their last guess is missing, and the next sync asks again.
    console.error("[categories] not queued", { userId, error });
  }
}

/** Returns how many payments got a category. Every name is asked once, also when nobody knows. */
export async function askModelForCategories(db: Database, userId: string): Promise<number> {
  if (!canAskModel()) return 0;
  const [categories, owner] = await Promise.all([
    db
      .select({ id: category.id, name: category.name })
      .from(category)
      .where(and(eq(category.user_id, userId), eq(category.classification, "expense")))
      .orderBy(category.id),
    db.select({ name: user.name }).from(user).where(eq(user.id, userId)).limit(1),
  ]);
  const others = categories.filter((item) => /^other\b/i.test(item.name)).map((item) => item.id);
  const choices = new Map(
    categories
      .filter((item) => !others.includes(item.id) && item.name !== UNKNOWN)
      .map((item) => [item.name, item.id]),
  );
  if (choices.size < 2) return 0;

  // Also checked when saving: the user may have chosen something in the meantime.
  const isOpen = and(
    eq(transaction.kind, "standard"),
    lt(transaction.amount, "0"),
    isNull(transaction.reviewed_at),
    or(isNull(transaction.category_source), eq(transaction.category_source, "known")),
    others.length
      ? or(isNull(transaction.category_id), inArray(transaction.category_id, others))
      : isNull(transaction.category_id),
  );
  const rows = await db
    .select({
      id: transaction.id,
      amount: transaction.amount,
      description: transaction.description,
      merchant: merchant.name,
    })
    .from(transaction)
    .innerJoin(account, eq(transaction.account_id, account.id))
    .leftJoin(merchant, eq(transaction.merchant_id, merchant.id))
    .where(and(eq(account.user_id, userId), isOpen));

  const idsByName = new Map<string, { name: string; ids: number[] }>();
  for (const row of rows) {
    const parsed = parseDescription(row.description, Number(row.amount));
    // A payment request is from a person, and its text is their note.
    if (parsed.via) continue;
    const given = row.merchant ?? merchantNameFrom(parsed.text);
    // A long number can be a customer or an account, and says nothing about the shop.
    const name = given && /\d{5}/.test(given) ? merchantNameFrom(given) : given;
    if (!name || looksPersonal(name, owner[0]?.name ?? null)) continue;
    const key = name.toLowerCase();
    const group = idsByName.get(key);
    if (group) group.ids.push(row.id);
    else idsByName.set(key, { name, ids: [row.id] });
  }

  const criteria = Object.fromEntries([
    ...[...choices.keys()].map((name) => [
      name,
      DEFAULT_NAMES.has(name) ? (HINTS[name] ?? null) : null,
    ]),
    [UNKNOWN, "A person's name, or impossible to tell"],
  ]);
  const groups = [...idsByName.values()];
  let filled = 0;
  for (let i = 0; i < groups.length; i += BATCH) {
    const batch = groups.slice(i, i + BATCH);
    let found: (number | null)[];
    try {
      found = await ask(
        batch.map((item) => item.name),
        criteria,
        choices,
      );
    } catch (error) {
      // Often the free allowance for the day. What is left gets asked after the next sync.
      console.error("[categories] model failed", { userId, error });
      break;
    }
    const idsByCategory = new Map<number | null, number[]>();
    batch.forEach((item, index) => {
      const id = found[index]!;
      idsByCategory.set(id, [...(idsByCategory.get(id) ?? []), ...item.ids]);
    });
    for (const [categoryId, ids] of idsByCategory) {
      if (categoryId != null) filled += ids.length;
      for (let j = 0; j < ids.length; j += UPDATE_CHUNK) {
        await db
          .update(transaction)
          .set({
            // Marked as asked when there was no good answer, so it isn't asked again.
            category_source: "ai",
            ...(categoryId != null && { category_id: categoryId }),
            updated_at: new Date(),
          })
          .where(and(inArray(transaction.id, ids.slice(j, j + UPDATE_CHUNK)), isOpen));
      }
    }
  }
  // Refunds follow the shop they came from.
  if (filled) await enrichUserTransactions(db, userId);
  return filled;
}

async function ask(
  names: string[],
  criteria: Record<string, string | null>,
  choices: Map<string, number>,
): Promise<(number | null)[]> {
  // Newer than the generated types.
  const run = env.AI.run.bind(env.AI) as unknown as (
    model: string,
    input: Record<string, unknown>,
  ) => Promise<Answers>;
  const { answers } = await run(MODEL, {
    model: "clef-2",
    state: { names },
    questions: Object.fromEntries(
      names.map((name, index) => [
        `n${index}`,
        { type: "choice", instructions: `${QUESTION} The name: "${name}"`, criteria },
      ]),
    ),
  });
  if (!answers) throw new Error("The model gave no answers");
  return names.map((_, index) => {
    const { choice, probabilities } = answers[`n${index}`] ?? {};
    if (choice == null || (probabilities?.[choice] ?? 0) < SURE) return null;
    return choices.get(choice) ?? null;
  });
}
