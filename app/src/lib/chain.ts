// Read-only X Layer mainnet access for the "try without a wallet" mode
// (CLAUDE.md §7): browsing, live quotes and the public verifier all work
// with zero wallet connected, using public RPC reads only.
import { createPublicClient, defineChain, http, type Chain, type PublicClient } from "viem";

export const RPC_URLS = ["https://rpc.xlayer.tech", "https://xlayerrpc.okx.com"] as const;

export const xLayer: Chain = defineChain({
  id: 196,
  name: "X Layer",
  nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: {
    default: { http: [...RPC_URLS] },
  },
  blockExplorers: {
    default: { name: "OKLink", url: "https://www.oklink.com/xlayer" },
  },
});

const clients: PublicClient[] = RPC_URLS.map((url) =>
  createPublicClient({ chain: xLayer, transport: http(url, { timeout: 6_000 }) }) as PublicClient,
);

/** Tries each configured RPC in order; returns the first that answers. */
export async function withFallbackRpc<T>(fn: (client: PublicClient) => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (const client of clients) {
    try {
      return await fn(client);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

export async function getLatestBlockNumber(): Promise<bigint> {
  return withFallbackRpc((client) => client.getBlockNumber());
}
