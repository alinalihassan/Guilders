import type {
  ConnectResult,
  DeregisterUserResult,
  IProvider,
  ProviderAccount,
  ProviderInstitution,
  ProviderName,
  ProviderTransaction,
  RefreshConnectionResult,
  RegisterUserResult,
} from "../types";

const USE_KEY = "Connect Trading 212 from Settings → Connections with an API key.";

/** Connected with a key (see `connect.ts`) and read as a whole portfolio (see `sync.ts`). */
export class Trading212Provider implements IProvider {
  readonly name: ProviderName = "Trading212";
  readonly enabled = true;

  async getInstitutions(): Promise<ProviderInstitution[]> {
    return [];
  }

  async registerUser(_userId: string): Promise<RegisterUserResult> {
    return { success: false, error: USE_KEY };
  }

  /** The key stays in Trading 212, where only its owner can delete it. */
  async deregisterUser(): Promise<DeregisterUserResult> {
    return { success: true };
  }

  async connect(): Promise<ConnectResult> {
    return { success: false, error: USE_KEY };
  }

  async reconnect(): Promise<ConnectResult> {
    return { success: false, error: USE_KEY };
  }

  async refreshConnection(): Promise<RefreshConnectionResult> {
    return { success: true };
  }

  async getAccounts(): Promise<ProviderAccount[]> {
    throw new Error("Trading 212 is read as a whole portfolio");
  }

  async getTransactions(): Promise<ProviderTransaction[]> {
    throw new Error("Trading 212 is read as a whole portfolio");
  }
}
