import type { ProviderName } from "../providers/types";

// --- SnapTrade ---

export type SnapTradeEventType =
  | "CONNECTION_ADDED"
  | "CONNECTION_DELETED"
  | "CONNECTION_BROKEN"
  | "CONNECTION_FIXED"
  | "NEW_ACCOUNT_AVAILABLE"
  | "ACCOUNT_TRANSACTIONS_INITIAL_UPDATE"
  | "ACCOUNT_TRANSACTIONS_UPDATED"
  | "ACCOUNT_HOLDINGS_UPDATED"
  | "ACCOUNT_REMOVED"
  | "USER_DELETED";

export type SnapTradeWebhookPayload = {
  userId: string;
  brokerageId?: string;
  brokerageAuthorizationId?: string;
  accountId?: string;
};

export type SnapTradeWebhookEvent = {
  source: "snaptrade";
  eventType: SnapTradeEventType;
  payload: SnapTradeWebhookPayload;
};

// --- EnableBanking ---

export type EnableBankingEventType = "CONNECTION_CREATED";

export type EnableBankingWebhookPayload = {
  userId: string;
  institutionConnectionId: number;
};

export type EnableBankingWebhookEvent = {
  source: "enablebanking";
  eventType: EnableBankingEventType;
  payload: EnableBankingWebhookPayload;
};

// --- Teller ---

export type TellerEventType =
  | "ENROLLMENT_CREATED"
  | "TRANSACTIONS_UPDATED"
  | "ENROLLMENT_DISCONNECTED";

export type TellerWebhookPayload = {
  userId: string;
  institutionConnectionId: number;
};

export type TellerWebhookEvent = {
  source: "teller";
  eventType: TellerEventType;
  payload: TellerWebhookPayload;
};

// --- Provider cleanup ---

export type ProviderUserCleanupEvent = {
  source: "provider-user-cleanup";
  eventType: "deregister-user";
  payload: {
    providerName: ProviderName;
    userId: string;
    /** Passed so worker can deregister without DB (Teller: enrollment secret). */
    userSecret?: string;
    /** Passed so worker can delete sessions without DB (EnableBanking: connection_id per institution). */
    connectionIds?: string[];
  };
};

export type UserFilesCleanupEvent = {
  source: "user-files-cleanup";
  eventType: "delete-user-files";
  payload: {
    userId: string;
  };
};

/** One update of one connection. */
export type ConnectionSyncEvent = {
  source: "connection-sync";
  eventType: "sync";
  payload: {
    providerName: ProviderName;
    userId: string;
    institutionConnectionId: number;
  };
};

/** Ask the model about shops that nothing else recognised. */
export type CategoriesEvent = {
  source: "categories";
  eventType: "ask";
  payload: { userId: string };
};

// --- Union ---

export type WebhookEvent =
  | SnapTradeWebhookEvent
  | EnableBankingWebhookEvent
  | TellerWebhookEvent
  | ProviderUserCleanupEvent
  | UserFilesCleanupEvent
  | ConnectionSyncEvent
  | CategoriesEvent;
