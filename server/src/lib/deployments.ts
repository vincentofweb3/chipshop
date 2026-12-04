// Loads the single source of truth for on-chain values (CLAUDE.md §0.9).
// A `null` value means "pending deploy" -- callers must render/handle that,
// never invent a placeholder address.

import { readFileSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "./env.js";

export interface Deployments {
  chainId: number;
  explorer: string;
  usdt0: string;
  tapeout: {
    factory: string;
    opener: string;
    siteRegistry: string;
    domainBinding: string;
    tapeSendHub: string;
  };
  chipshop: {
    processor: {
      circuits: string;
      transistors: string;
      number: number;
      name: string;
      tx: string | null;
      provisional?: boolean;
    };
    templateT1: { id: string | null; gateCount: number | null; netlistSha256: string | null; tx: string | null };
    hq: { id: string | null; container: string | null; dewebName: string | null; gatewayUrl: string | null; tx: string | null };
    market: { address: string | null; deployBlock: number | null; verifiedOnOklink: boolean; tx: string | null };
    treasury: string | null;
    deliveryX25519Pub: string | null;
  };
  exampleShops: unknown[];
  decisions: { paymentPath: string; storagePath: string | null; refOnlyNetlistAccepted: boolean };
  wallets: Record<string, { address: string; okbWei: string; readAt: string }>;
}

let cached: Deployments | undefined;

export function loadDeployments(): Deployments {
  if (cached) return cached;
  const file = path.join(REPO_ROOT, "deployments", "xlayer.json");
  const raw = readFileSync(file, "utf8");
  cached = JSON.parse(raw) as Deployments;
  return cached;
}

/** Clears the in-process cache -- used by tests that write a temp deployments file. */
export function clearDeploymentsCache(): void {
  cached = undefined;
}

/** `null` -> "pending deploy", per CLAUDE.md §0.9. Never a placeholder address. */
export function renderAddress(addr: string | null | undefined): string {
  return addr ?? "pending deploy";
}
