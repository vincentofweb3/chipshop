// Real chain reads for the landing page's live counter strip (CLAUDE.md §7:
// "a live counter strip (shops, sales, USD₮0 volume, read from chain)").
// This was still showing placeholder dashes with a "goes live once deployed"
// note -- the market has been deployed and taking real sales for days.

import { parseAbi } from "viem";
import { withFallbackRpc } from "./chain.js";
import { DEPLOYMENTS } from "./deployments.js";

const MARKET_ABI = parseAbi([
  "function stats() view returns (uint256 shopCount, uint256 productCount, uint256 receiptCount, uint256 volume)",
]);

export interface LandingStats {
  shopCount: bigint;
  productCount: bigint;
  receiptCount: bigint;
  volume: bigint;
}

export async function fetchLandingStats(): Promise<LandingStats | null> {
  const market = DEPLOYMENTS.chipshop.market.address;
  if (!market) return null;
  const [shopCount, productCount, receiptCount, volume] = await withFallbackRpc((client) =>
    client.readContract({ address: market as `0x${string}`, abi: MARKET_ABI, functionName: "stats" }),
  );
  return { shopCount, productCount, receiptCount, volume };
}

export function formatUsd0(units: bigint): string {
  return (Number(units) / 1e6).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
