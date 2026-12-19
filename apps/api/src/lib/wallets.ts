/**
 * What a public wallet address holds, read straight from each coin's network through free public
 * nodes. An address can only be looked at: nothing here could ever move anything.
 */
const TIMEOUT_MS = 8_000;
const PREFIX = "wallet:";

type Chain = {
  coin: string;
  name: string;
  matches: RegExp;
  balance: (address: string) => Promise<number>;
};

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status}`);
  return (await response.json()) as T;
}

async function rpc<T>(url: string, method: string, params: unknown[]): Promise<T> {
  const data = await json<{ result?: T; error?: { message?: string } }>(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (data.result == null) throw new Error(data.error?.message ?? "No answer");
  return data.result;
}

const CHAINS: Record<string, Chain> = {
  bitcoin: {
    coin: "BTC",
    name: "Bitcoin",
    matches: /^(bc1[ac-hj-np-z02-9]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/,
    balance: async (address) => {
      const { chain_stats: stats } = await json<{
        chain_stats: { funded_txo_sum: number; spent_txo_sum: number };
      }>(`https://mempool.space/api/address/${address}`);
      return (stats.funded_txo_sum - stats.spent_txo_sum) / 1e8;
    },
  },
  ethereum: {
    coin: "ETH",
    name: "Ethereum",
    matches: /^0x[0-9a-fA-F]{40}$/,
    balance: async (address) => {
      const wei = await rpc<string>("https://ethereum-rpc.publicnode.com", "eth_getBalance", [
        address,
        "latest",
      ]);
      // Down to eight decimals first, so the number fits without losing any of them.
      return Number(BigInt(wei) / 10n ** 10n) / 1e8;
    },
  },
  solana: {
    coin: "SOL",
    name: "Solana",
    matches: /^[1-9A-HJ-NP-Za-km-z]{43,44}$/,
    balance: async (address) => {
      const { value } = await rpc<{ value: number }>(
        "https://solana-rpc.publicnode.com",
        "getBalance",
        [address],
      );
      return value / 1e9;
    },
  },
};

export type Wallet = { coin: string; name: string; units: number; reference: string };

/** Null when this isn't an address of a network we know. Throws when the network can't be reached. */
export async function readWallet(address: string): Promise<Wallet | null> {
  const trimmed = address.trim();
  const found = Object.entries(CHAINS).find(([, chain]) => chain.matches.test(trimmed));
  if (!found) return null;
  const [id, chain] = found;
  return {
    coin: chain.coin,
    name: chain.name,
    units: await chain.balance(trimmed),
    reference: `${PREFIX}${id}:${trimmed}`,
  };
}

/** The address an account was made from, saved where a connection keeps its own account number. */
export function walletAddress(providerAccountId: string | null): string | null {
  return providerAccountId?.startsWith(PREFIX)
    ? providerAccountId.slice(providerAccountId.lastIndexOf(":") + 1)
    : null;
}
