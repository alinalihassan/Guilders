import { sql } from "drizzle-orm";

import { createDb } from "../src/lib/db";

/**
 * Runs before the migrations. The database refuses the same bank payment twice in one account, and
 * that rule can't be added while there still are some from before it. Does nothing when there are
 * none. `to_jsonb` reads columns that an older database may not have yet.
 */
const db = createDb();

type Row = Record<string, unknown>;
async function rows(query: ReturnType<typeof sql>): Promise<Row[]> {
  const result = (await db.execute(query)) as unknown as { rows: Row[] };
  return result.rows;
}

const [table] = await rows(sql`select to_regclass('public.transaction') as name`);
if (table?.name) {
  // The balance of a connected account comes from the bank, so it doesn't change with these.
  const removed = await rows(sql`
    with copies as (
      select t.id, row_number() over (
        partition by t.account_id, t.provider_transaction_id, t.amount, t.timestamp::date
        order by to_jsonb(t)->>'reviewed_at' is null, t.category_id is null, t.id
      ) as number
      from transaction t
      join account a on a.id = t.account_id
      where t.provider_transaction_id is not null and a.institution_connection_id is not null
    )
    delete from transaction where id in (select id from copies where number > 1) returning id
  `);
  // Not exact copies, so these may be real. They stay, without the number of the bank.
  const kept = await rows(sql`
    with copies as (
      select id, row_number() over (
        partition by account_id, provider_transaction_id order by id
      ) as number
      from transaction where provider_transaction_id is not null
    )
    update transaction set provider_transaction_id = null
    where id in (select id from copies where number > 1) returning id
  `);
  if (removed.length) console.log(`Removed ${removed.length} payments that were in twice`);
  if (kept.length) console.log(`Kept ${kept.length} payments that only looked alike`);
}
process.exit(0);
