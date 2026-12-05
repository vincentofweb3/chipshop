// Real chain reads for the Storefront page (CLAUDE.md §7 `#/s/:shopId`,
// "a datasheet header plus product grid" -- not in the provided mockups,
// ours to design). shops() is a fast single call; ownerOf() too. The
// product list only exists as ProductListed events filtered by the
// indexed shopId topic, paged in 100-block windows (same RPC constraint as
// product.ts/verify.ts).

import { parseAbi } from "viem";
import { withFallbackRpc } from "./chain.js";
import { DEPLOYMENTS } from "./deployments.js";
import { cachedScan } from "./eventCache.js";
import { policyFromBits } from "./product.js";
import type { ShopPolicy } from "./license.js";

const MARKET_ABI = parseAbi([
  "function shops(uint256 shopId) view returns (bool registered, uint8 policy)",
  "event ProductListed(uint256 indexed productId, uint256 indexed shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, string cipherRef, bytes sealedKeyForService, string meta)",
]);
const PROCESSOR_ABI = parseAbi(["function ownerOf(uint256 id) view returns (address)"]);

export interface RealShop {
  shopId: bigint;
  registered: boolean;
  policy: ShopPolicy;
  owner: `0x${string}` | null;
}

export interface ShopProductSummary {
  productId: bigint;
  basePrice: bigint;
  meta: string;
}

export async function fetchShop(shopId: bigint): Promise<RealShop> {
  const market = DEPLOYMENTS.chipshop.market.address;
  if (!market) throw new Error("ChipShopMarket is not deployed yet");
  const addr = market as `0x${string}`;
  const processor = DEPLOYMENTS.chipshop.processor.circuits as `0x${string}`;

  const [registered, policyBits] = await withFallbackRpc((client) =>
    client.readContract({ address: addr, abi: MARKET_ABI, functionName: "shops", args: [shopId] }),
  );
  if (!registered) throw new Error(`no registered shop #${shopId}`);

  let owner: `0x${string}` | null = null;
  try {
    owner = await withFallbackRpc((client) =>
      client.readContract({ address: processor, abi: PROCESSOR_ABI, functionName: "ownerOf", args: [shopId] }),
    );
  } catch {
    owner = null; // circuit might not exist on this processor the way we expect -- don't block the page on it
  }

  return { shopId, registered, policy: policyFromBits(policyBits), owner };
}

/**
 * Slow: pages ProductListed in 100-block windows from deployBlock, filtered
 * by the indexed shopId. Cached per-shop and resumed from the last scanned
 * block (eventCache.ts) -- a shop can list new products later, so this is
 * an append-only cache, not a one-shot lookup.
 */
export async function fetchShopProducts(shopId: bigint): Promise<ShopProductSummary[]> {
  const market = DEPLOYMENTS.chipshop.market.address as `0x${string}`;
  const deployBlock = BigInt(DEPLOYMENTS.chipshop.market.deployBlock ?? 0);
  return withFallbackRpc(async (client) => {
    const latest = await client.getBlockNumber();
    return cachedScan(`shopProducts.${shopId}`, deployBlock, latest, async (start0, end0) => {
      const out: ShopProductSummary[] = [];
      for (let start = start0; start <= end0; start += 100n) {
        const end = start + 99n > end0 ? end0 : start + 99n;
        const logs = await client.getContractEvents({
          address: market,
          abi: MARKET_ABI,
          eventName: "ProductListed",
          args: { shopId },
          fromBlock: start,
          toBlock: end,
        });
        for (const log of logs) {
          if (log.args.productId !== undefined) {
            out.push({ productId: log.args.productId, basePrice: log.args.basePrice ?? 0n, meta: log.args.meta ?? "" });
          }
        }
      }
      return out;
    });
  });
}

export function formatUsd0(units: bigint): string {
  return (Number(units) / 1e6).toFixed(2);
}
