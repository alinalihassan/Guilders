import { saveInstitutionConnection } from "../lib/connections";
import { createDb } from "../lib/db";
import { clientFromSecret } from "../providers/enablebanking/credentials";
import { verifyState } from "../providers/state";
import type { EnableBankingWebhookEvent } from "../queues/types";

type Outcome = "connected" | "cancelled" | "failed" | "no-accounts";

/** Back to the app, which says how it went. */
function backToDashboard(outcome: Outcome): Response {
  const url = new URL("/settings/connections", process.env.DASHBOARD_URL);
  url.searchParams.set("bank", outcome);
  return Response.redirect(url.toString(), 302);
}

/** Someone comes back here from their bank after allowing, or refusing, access. */
export async function handleEnableBankingCallback(
  _request: Request,
  env: Env,
  url: URL,
): Promise<Response> {
  const error = url.searchParams.get("error");
  if (error) {
    console.warn("[EnableBanking callback] refused", error);
    return backToDashboard(error === "access_denied" ? "cancelled" : "failed");
  }

  const code = url.searchParams.get("code");
  const secret = process.env.GUILDERS_SECRET;
  const state = secret && (await verifyState(url.searchParams.get("state") ?? "", secret));
  if (!code || !state) {
    console.error("[EnableBanking callback] invalid request");
    return backToDashboard("failed");
  }

  try {
    const db = createDb();
    const record = await db.query.provider.findFirst({ where: { name: "EnableBanking" } });
    const connection =
      record &&
      (await db.query.providerConnection.findFirst({
        where: { provider_id: record.id, user_id: state.userId },
      }));
    if (!connection?.secret) return backToDashboard("failed");

    const client = await clientFromSecret(connection.secret);
    const session = await client.authorizeSession(code);
    // Enable Banking leaves out accounts that weren't linked to the app there first.
    if (!session.accounts?.length) return backToDashboard("no-accounts");

    const event: EnableBankingWebhookEvent = {
      source: "enablebanking",
      eventType: "CONNECTION_CREATED",
      payload: {
        userId: state.userId,
        institutionConnectionId: await saveInstitutionConnection(db, {
          institutionId: state.institutionId,
          providerConnectionId: connection.id,
          connectionId: session.session_id,
        }),
      },
    };
    await env.WEBHOOK_QUEUE.send(event);
    return backToDashboard("connected");
  } catch (callbackError) {
    console.error("[EnableBanking callback] failed", callbackError);
    return backToDashboard("failed");
  }
}
