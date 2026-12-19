import { env } from "cloudflare:workers";
import { and, eq, inArray, isNull, lt, ne, or } from "drizzle-orm";

import { institutionConnection } from "../db/schema/institution-connections";
import { ProviderError } from "../providers/provider-error";
import type { ProviderName } from "../providers/types";
import type { ConnectionSyncEvent } from "../queues/types";
import { recordBalances } from "./balances";
import { createDb, type Database } from "./db";
import { newestTransactionId, newTransactionsMessage, sendPush } from "./push";
import { syncConnectionData } from "./sync-connection-data";

export type ConnectionToSync = {
  providerName: ProviderName;
  userId: string;
  institutionConnectionId: number;
};

export type SyncOutcome =
  | { status: "done" }
  /** Another update of this connection was already on its way. */
  | { status: "skipped" }
  | { status: "failed"; message: string; error?: unknown };

/** An update that takes longer than this has died, so another one may start. */
const STUCK_AFTER_MS = 15 * 60 * 1000;
const UNKNOWN_PROBLEM = "Something went wrong on our side. We'll try again in a few hours.";
const LONGEST_MESSAGE = 300;
/** The most messages Cloudflare takes in one go. */
const QUEUE_BATCH = 100;

/**
 * Does an update and writes down how it went, so it can be shown. The work may give back a
 * message for a part that failed while the rest came in.
 */
export async function trackSync(
  db: Database,
  institutionConnectionId: number,
  work: () => Promise<string | null>,
): Promise<SyncOutcome> {
  const mine = eq(institutionConnection.id, institutionConnectionId);
  const [started] = await db
    .update(institutionConnection)
    .set({ sync_status: "running", sync_changed_at: new Date() })
    .where(
      and(
        mine,
        or(
          isNull(institutionConnection.sync_status),
          ne(institutionConnection.sync_status, "running"),
          lt(institutionConnection.sync_changed_at, new Date(Date.now() - STUCK_AFTER_MS)),
        ),
      ),
    )
    .returning({ id: institutionConnection.id });
  if (!started) return { status: "skipped" };

  let outcome: SyncOutcome;
  try {
    const problem = await work();
    outcome = problem ? { status: "failed", message: problem } : { status: "done" };
  } catch (error) {
    const known = error instanceof ProviderError;
    console.error("[sync] failed", { institutionConnectionId, error });
    outcome = { status: "failed", message: known ? error.message : UNKNOWN_PROBLEM, error };
  }

  // What did come in counts for today, also when something else went wrong.
  await recordBalances(db, { connectionId: institutionConnectionId }).catch((error) =>
    console.error("[sync] balances not recorded", { institutionConnectionId, error }),
  );
  const now = new Date();
  await db
    .update(institutionConnection)
    .set(
      outcome.status === "done"
        ? { sync_status: "done", sync_changed_at: now, sync_error: null, last_synced_at: now }
        : {
            sync_status: "failed",
            sync_changed_at: now,
            sync_error: outcome.message.slice(0, LONGEST_MESSAGE),
          },
    )
    .where(mine);
  return outcome;
}

export async function syncConnection(connection: ConnectionToSync): Promise<SyncOutcome> {
  const db = createDb();
  const id = connection.institutionConnectionId;
  const [before, newest] = await Promise.all([
    db.query.institutionConnection.findFirst({ where: { id }, columns: { last_synced_at: true } }),
    newestTransactionId(db, id),
  ]);
  const outcome = await trackSync(db, id, () => syncConnectionData(connection));
  // Not the first time: that brings in years of payments, with the user looking at it.
  if (outcome.status !== "skipped" && before?.last_synced_at) {
    const message = await newTransactionsMessage(db, id, newest).catch(() => null);
    if (message) await sendPush(db, connection.userId, message);
  }
  return outcome;
}

/** Gives every connection its own job, so a slow or broken bank doesn't hold up the others. */
export async function queueSyncs(db: Database, connections: ConnectionToSync[]): Promise<void> {
  if (!connections.length) return;
  for (let i = 0; i < connections.length; i += QUEUE_BATCH) {
    const batch = connections.slice(i, i + QUEUE_BATCH);
    // Written first: the job may start before this function is done.
    await db
      .update(institutionConnection)
      .set({ sync_status: "queued", sync_changed_at: new Date() })
      .where(
        and(
          inArray(
            institutionConnection.id,
            batch.map((item) => item.institutionConnectionId),
          ),
          or(
            isNull(institutionConnection.sync_status),
            ne(institutionConnection.sync_status, "running"),
          ),
        ),
      );
    await env.WEBHOOK_QUEUE.sendBatch(
      batch.map((payload) => ({
        body: {
          source: "connection-sync",
          eventType: "sync",
          payload,
        } satisfies ConnectionSyncEvent,
      })),
    );
  }
}
