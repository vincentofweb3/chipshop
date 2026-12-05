// Real chain reads for Explore (CLAUDE.md §7 `#/explore`, "product grid").
// productId is a global, sequential counter (`nextProductId` on
// ChipShopMarket) -- no log scan needed to list every product, just
// products(1..nextProductId-1) in parallel. Titles (`meta`, only in the
// ProductListed event) are fetched separately per product via the same
// permanently-cached lookup product.ts's Product page uses.

import { parseAbi } from "viem";
import { withFallbackRpc } from "./chain.js";
import { DEPLOYMENTS } from "./deployments.js";
import { fetchProductMeta } from "./product.js";

const MARKET_ABI = parseAbi([
  "function nextProductId() view returns (uint256)",
  "function products(uint256 productId) view returns (uint256 shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, bool active, uint32 sales)",
]);

export interface ExploreProduct {
  productId: bigint;
  shopId: bigint;
  basePrice: bigint;
  active: boolean;
  sales: number;
  meta: string | null; // null until the (cached) meta lookup resolves
}

export async function fetchAllProducts(): Promise<ExploreProduct[]> {
  const market = DEPLOYMENTS.chipshop.market.address;
  if (!market) throw new Error("ChipShopMarket is not deployed yet");
  const addr = market as `0x${string}`;

  const count = await withFallbackRpc((client) =>
    client.readContract({ address: addr, abi: MARKET_ABI, functionName: "nextProductId" }),
  );
  const ids = Array.from({ length: Number(count) - 1 }, (_, i) => BigInt(i + 1));

  const products = await Promise.all(
    ids.map(async (productId) => {
      const [shopId, basePrice, , , active, sales] = await withFallbackRpc((client) =>
        client.readContract({ address: addr, abi: MARKET_ABI, functionName: "products", args: [productId] }),
      );
      return { productId, shopId, basePrice, active, sales, meta: null as string | null };
    }),
  );
  return products.filter((p) => p.active);
}

/** Fills in `meta` (the title) progressively -- call after the initial render. */
export async function fetchMetaFor(products: ExploreProduct[]): Promise<Map<string, string>> {
  const entries = await Promise.all(
    products.map(async (p) => {
      const meta = await fetchProductMeta(p.productId).catch(() => null);
      return [p.productId.toString(), meta?.meta ?? ""] as const;
    }),
  );
  return new Map(entries);
}

export function formatUsd0(units: bigint): string {
  return (Number(units) / 1e6).toFixed(2);
}
