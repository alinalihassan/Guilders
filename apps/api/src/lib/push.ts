import { and, desc, eq, gt, inArray, max } from "drizzle-orm";

import { account } from "../db/schema/accounts";
import { category } from "../db/schema/categories";
import { merchant } from "../db/schema/merchants";
import { pushToken } from "../db/schema/push";
import { transaction } from "../db/schema/transactions";
import type { Database } from "./db";

/** Expo passes a message on to Apple or Google. It needs no key of ours. */
const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_TOKEN = /^Expo(nent)?PushToken\[[^\]]+\]$/;

export type PushMessage = {
  title: string;
  body: string;
  /** Where the app goes when the notification is tapped, as a path in the app. */
  url: string;
};

export function isPushToken(value: string): boolean {
  return EXPO_TOKEN.test(value);
}

/** Saves a device for this user. A device someone else used before is theirs no longer. */
export async function savePushToken(
  db: Database,
  userId: string,
  device: { token: string; platform: "ios" | "android"; show_amounts: boolean },
): Promise<void> {
  await db
    .insert(pushToken)
    .values({ user_id: userId, ...device })
    .onConflictDoUpdate({
      target: pushToken.token,
      set: {
        user_id: userId,
        platform: device.platform,
        show_amounts: device.show_amounts,
        updated_at: new Date(),
      },
    });
}

export async function removePushToken(db: Database, userId: string, token: string): Promise<void> {
  await db.delete(pushToken).where(and(eq(pushToken.user_id, userId), eq(pushToken.token, token)));
}

type Ticket = { status: "ok" | "error"; details?: { error?: string } };

/**
 * Sends one message to each device. `write` gets whether that device shows amounts. A device that
 * removed the app is forgotten. Never throws: a notification is not worth failing a sync for.
 */
export async function sendPush(
  db: Database,
  userId: string,
  write: (showAmounts: boolean) => PushMessage,
): Promise<number> {
  try {
    const devices = await db.select().from(pushToken).where(eq(pushToken.user_id, userId));
    if (!devices.length) return 0;
    const response = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(
        devices.map((device) => {
          const { title, body, url } = write(device.show_amounts);
          return { to: device.token, title, body, sound: "default", data: { url } };
        }),
      ),
    });
    if (!response.ok) {
      console.error("[push] not sent", { userId, status: response.status });
      return 0;
    }
    const { data: tickets = [] } = (await response.json()) as { data?: Ticket[] };
    const gone = devices.filter(
      (_, index) => tickets[index]?.details?.error === "DeviceNotRegistered",
    );
    if (gone.length) {
      await db.delete(pushToken).where(
        inArray(
          pushToken.id,
          gone.map((device) => device.id),
        ),
      );
    }
    return tickets.filter((ticket) => ticket.status === "ok").length;
  } catch (error) {
    console.error("[push] not sent", { userId, error });
    return 0;
  }
}

/** The newest transaction of a connection, to tell afterwards which ones a sync brought in. */
export async function newestTransactionId(db: Database, connectionId: number): Promise<number> {
  const [row] = await db
    .select({ id: max(transaction.id) })
    .from(transaction)
    .innerJoin(account, eq(transaction.account_id, account.id))
    .where(eq(account.institution_connection_id, connectionId));
  return row?.id ?? 0;
}

function money(amount: string, currency: string): string {
  const value = Number(amount);
  const text = new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(
    Math.abs(value),
  );
  return `${value < 0 ? "-" : "+"}${text}`;
}

/** What a sync brought in, as one message: the payment itself, or how many there are. */
export async function newTransactionsMessage(
  db: Database,
  connectionId: number,
  after: number,
): Promise<((showAmounts: boolean) => PushMessage) | null> {
  const rows = await db
    .select({
      id: transaction.id,
      amount: transaction.amount,
      currency: transaction.currency,
      description: transaction.description,
      kind: transaction.kind,
      merchant: merchant.name,
      category: category.name,
      // The same as "to review" everywhere else.
      reviewed_at: transaction.reviewed_at,
      category_id: transaction.category_id,
    })
    .from(transaction)
    .innerJoin(account, eq(transaction.account_id, account.id))
    .leftJoin(merchant, eq(transaction.merchant_id, merchant.id))
    .leftJoin(category, eq(transaction.category_id, category.id))
    .where(and(eq(account.institution_connection_id, connectionId), gt(transaction.id, after)))
    .orderBy(desc(transaction.timestamp));
  if (!rows.length) return null;

  const unsorted = rows.filter(
    (row) =>
      !row.reviewed_at &&
      row.kind === "standard" &&
      (row.category_id == null || /^other/i.test(row.category ?? "")),
  ).length;

  if (rows.length === 1) {
    const [only] = rows as [(typeof rows)[number]];
    const filed =
      only.kind === "transfer" ? "Transfer" : unsorted ? "Needs a category" : only.category;
    return (showAmounts) => ({
      title: only.merchant ?? only.description,
      body: [showAmounts ? money(only.amount, only.currency) : null, filed]
        .filter(Boolean)
        .join(" · "),
      url: `/transaction/${only.id}`,
    });
  }
  return () => ({
    title: `${rows.length} new transactions`,
    body: unsorted
      ? `${unsorted} ${unsorted === 1 ? "needs" : "need"} a category`
      : "All of them have a category",
    url: unsorted ? "/review" : "/",
  });
}
