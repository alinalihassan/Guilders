import type { ProviderConnection as DbProviderConnection } from "../../db/schema/provider-connections";

export type ProviderConnection = Omit<DbProviderConnection, "secret"> & { has_key: boolean };
export type ProviderConnections = ProviderConnection[];

/** Says that there is a key, never what it is. */
export function withoutSecret({ secret, ...rest }: DbProviderConnection): ProviderConnection {
  return { ...rest, has_key: !!secret };
}
