import type { InsertAccount } from "../db/schema/accounts";
import type { InsertTransaction } from "../db/schema/transactions";

export const PROVIDER_NAMES = [
  "EnableBanking",
  "SnapTrade",
  "Teller",
  "LunchFlow",
  "Trading212",
] as const;
export type ProviderName = (typeof PROVIDER_NAMES)[number];

export const PROVIDERS_REQUIRING_SECRET: readonly ProviderName[] = [
  "EnableBanking",
  "SnapTrade",
  "Teller",
  "LunchFlow",
  "Trading212",
];
export const API_KEY_PROVIDERS: readonly ProviderName[] = [
  "EnableBanking",
  "LunchFlow",
  "Trading212",
];

export type ProviderInstitution = {
  name: string;
  logo_url: string;
  provider_institution_id: string;
  enabled: boolean;
  country: string | null;
};

export type ConnectionParams = {
  userId: string;
  institutionId: number;
  connectionId?: string;
};

export type AccountParams = {
  userId: string;
  connectionId: number;
};

export type TransactionParams = {
  /** Our own id. The provider's is only unique within one connection. */
  id: number;
  accountId: string;
};

export type ProviderAccount = InsertAccount & {
  user_id: string;
  /** Set when the balance couldn't be read, so a sync keeps the one it has. */
  balance_unknown?: boolean;
};

export type ProviderTransaction = InsertTransaction & {
  merchant_name?: string | null;
  provider_category?: string | null;
};

export type ConnectResult = {
  success: boolean;
  error?: string;
  data?: {
    redirectURI: string;
    type: "redirect" | "popup";
  };
};

export type RegisterUserResult = {
  success: boolean;
  error?: string;
  data?: {
    userId: string;
    userSecret: string;
  };
};

export type DeregisterUserResult = {
  success: boolean;
  error?: string;
};

export type RefreshConnectionResult = {
  success: boolean;
  error?: string;
  data?: {
    redirectURI: string;
    type: "redirect" | "popup";
  };
};

/** Optional data so deregister can run without DB (e.g. after user is deleted). */
export type DeregisterUserOptions = {
  userSecret?: string;
  connectionIds?: string[];
};

export interface IProvider {
  readonly name: ProviderName;
  readonly enabled: boolean;
  getInstitutions(): Promise<ProviderInstitution[]>;
  registerUser(userId: string): Promise<RegisterUserResult>;
  deregisterUser(userId: string, options?: DeregisterUserOptions): Promise<DeregisterUserResult>;
  connect(params: ConnectionParams): Promise<ConnectResult>;
  reconnect(params: ConnectionParams): Promise<ConnectResult>;
  refreshConnection(connectionId: string): Promise<RefreshConnectionResult>;
  getAccounts(params: AccountParams): Promise<ProviderAccount[]>;
  getTransactions(params: TransactionParams): Promise<ProviderTransaction[]>;
}
