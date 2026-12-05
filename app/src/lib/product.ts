// Real chain reads for the Product page (CLAUDE.md §7 `#/p/:productId`):
// products()/shops() are single view calls (fast); the live quote() call is
// the authoritative price, recomputed on every license change. `meta`/
// `cipherRef` only live in the ProductListed event log, which this RPC
// pages in 100-block windows -- slow for an old product, so it's fetched
// separately and progressively rather than blocking the page.

import { parseAbi } from "viem";
import { withFallbackRpc } from "./chain.js";
import { DEPLOYMENTS } from "./deployments.js";
import { cachedLookup } from "./eventCache.js";
import type { ShopPolicy } from "./license.js";

const MARKET_ABI = parseAbi([
  "function products(uint256 productId) view returns (uint256 shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, bool active, uint32 sales)",
  "function shops(uint256 shopId) view returns (bool registered, uint8 policy)",
  "function quote(uint256 productId, uint8 userInputs) view returns (bool allowed, uint256 price, uint8 outputs)",
  "event ProductListed(uint256 indexed productId, uint256 indexed shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, string cipherRef, bytes sealedKeyForService, string meta)",
]);

export interface RealProduct {
  productId: bigint;
  shopId: bigint;
  basePrice: bigint;
  plainSha256: string;
  cipherSha256: string;
  active: boolean;
  sales: number;
  policy: ShopPolicy;
}

export function policyFromBits(bits: number): ShopPolicy {
  return { pc: (bits & 1) === 1, pa: ((bits >> 1) & 1) === 1, pr: ((bits >> 2) & 1) === 1 };
}

export async function fetchProduct(productId: bigint): Promise<RealProduct> {
  const market = DEPLOYMENTS.chipshop.market.address;
  if (!market) throw new Error("ChipShopMarket is not deployed yet");
  const addr = market as `0x${string}`;

  const product = await withFallbackRpc((client) =>
    client.readContract({ address: addr, abi: MARKET_ABI, functionName: "products", args: [productId] }),
  );
  const [shopId, basePrice, plainSha256, cipherSha256, active, sales] = product;
  if (shopId === 0n && basePrice === 0n) throw new Error(`no product #${productId}`);

  const shop = await withFallbackRpc((client) =>
    client.readContract({ address: addr, abi: MARKET_ABI, functionName: "shops", args: [shopId] }),
  );
  const [, policyBits] = shop;

  return { productId, shopId, basePrice, plainSha256, cipherSha256, active, sales, policy: policyFromBits(policyBits) };
}

export async function fetchQuote(productId: bigint, userInputs: number): Promise<{ allowed: boolean; price: bigint; outputs: number }> {
  const market = DEPLOYMENTS.chipshop.market.address as `0x${string}`;
  const [allowed, price, outputs] = await withFallbackRpc((client) =>
    client.readContract({ address: market, abi: MARKET_ABI, functionName: "quote", args: [productId, userInputs] }),
  );
  return { allowed, price, outputs };
}

export interface ProductMeta {
  cipherRef: string;
  meta: string;
}

/**
 * Slow (pages in 100-block windows from deployBlock): fetch separately,
 * don't block the page on it. A product's listing is immutable once
 * written, so the result is cached forever once found -- a repeat visit is
 * instant.
 */
export async function fetchProductMeta(productId: bigint): Promise<ProductMeta | null> {
  return cachedLookup(`productMeta.${productId}`, () => {
    const market = DEPLOYMENTS.chipshop.market.address as `0x${string}`;
    const deployBlock = BigInt(DEPLOYMENTS.chipshop.market.deployBlock ?? 0);
    return withFallbackRpc(async (client) => {
      const latest = await client.getBlockNumber();
      for (let start = deployBlock; start <= latest; start += 100n) {
        const end = start + 99n > latest ? latest : start + 99n;
        const logs = await client.getContractEvents({
          address: market,
          abi: MARKET_ABI,
          eventName: "ProductListed",
          args: { productId },
          fromBlock: start,
          toBlock: end,
        });
        if (logs.length) {
          const last = logs[logs.length - 1]!.args;
          return { cipherRef: last.cipherRef ?? "", meta: last.meta ?? "" };
        }
      }
      return null;
    });
  });
}

export function formatUsd0(units: bigint): string {
  return (Number(units) / 1e6).toFixed(2);
}
