// Shared viem clients. Chain id, RPC URL and the fee-bearing contract
// addresses all come from env / deployments/xlayer.json -- CLAUDE.md §0.3:
// never hardcode a fee, always read live values.

import {
  createPublicClient,
  createWalletClient,
  http,
  type Account,
  type Address,
  type Hex,
  type HttpTransport,
  type PublicClient,
  type WalletClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { xLayer } from "viem/chains";
import { loadEnv } from "./env.js";

loadEnv();

export const RPC_URL = process.env.RPC_URL ?? "https://rpc.xlayer.tech";
export const CHAIN_ID = Number(process.env.CHAIN_ID ?? "196");

if (CHAIN_ID !== 196) {
  // CLAUDE.md §0.1: mainnet only. A different chain id here is a config bug.
  console.warn(`[chain] CHAIN_ID env is ${CHAIN_ID}, expected 196 (X Layer mainnet)`);
}

// Explicit annotations below work around TS2742 ("inferred type cannot be
// named without a reference to an internal viem module") -- viem's inferred
// client return types reach into unexported submodules, which breaks
// declaration emission (tsconfig.base.json sets declaration: true).
type XLayerPublicClient = PublicClient<HttpTransport, typeof xLayer>;
type XLayerWalletClient = WalletClient<HttpTransport, typeof xLayer, Account>;

export const publicClient: XLayerPublicClient = createPublicClient({
  chain: xLayer,
  transport: http(RPC_URL),
});

function accountFromEnv(varName: string): ReturnType<typeof privateKeyToAccount> | undefined {
  const pk = process.env[varName];
  if (!pk) return undefined;
  const hex = (pk.startsWith("0x") ? pk : `0x${pk}`) as Hex;
  return privateKeyToAccount(hex);
}

/** Lazily built -- only throws when a route actually tries to use a missing key, not at import time. */
export function getRelayerWalletClient(): XLayerWalletClient {
  const account = accountFromEnv("RELAYER_PK");
  if (!account) {
    throw new Error("RELAYER_PK is not set in .env -- cannot submit relayed transactions");
  }
  return createWalletClient({ account, chain: xLayer, transport: http(RPC_URL) });
}

/** Pays for DeWEB fallback-storage uploads (CLAUDE.md §6, MAINNET_PLAYBOOK.md §1's "contingency" budget line). */
export function getDeployerWalletClient(): XLayerWalletClient {
  const account = accountFromEnv("DEPLOYER_PK");
  if (!account) {
    throw new Error("DEPLOYER_PK is not set in .env -- cannot submit DeWEB storage transactions");
  }
  return createWalletClient({ account, chain: xLayer, transport: http(RPC_URL) });
}

export function getDeliveryWalletClient(): XLayerWalletClient {
  const account = accountFromEnv("DELIVERY_PK");
  if (!account) {
    throw new Error("DELIVERY_PK is not set in .env -- delivery worker cannot call deliver()");
  }
  return createWalletClient({ account, chain: xLayer, transport: http(RPC_URL) });
}

export function parseAddress(value: string | null | undefined, label: string): Address {
  if (!value) {
    throw new Error(`${label} is not configured (pending deploy)`);
  }
  return value as Address;
}
