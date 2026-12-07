// Real chain reads for the seller Dashboard (CLAUDE.md §7 `#/dashboard`).
// No "shops owned by X" view exists on the contract, so this discovers
// candidate shops via ShopRegistered (filtered by the indexed owner topic
// at registration time), then re-checks current ownership with ownerOf()
// since the NFT can have changed hands since. Three sequential paged scans
// (ShopRegistered, then ProductListed, then Purchased, each in 100-block
// windows from deployBlock) -- slow today with only a few thousand blocks
// of history, and will only get slower. The real fix is the SQLite-cached
// server reads CLAUDE.md §6 describes; this direct-read path is the
// explicitly-allowed fallback ("the frontend can also read the chain
// directly") until that's wired up to a public endpoint.

import { parseAbi } from "viem";
import { withFallbackRpc } from "./chain.js";
import { DEPLOYMENTS } from "./deployments.js";
import { cachedScan, pagedConcurrent } from "./eventCache.js";
import { policyFromBits } from "./product.js";
import type { ShopPolicy } from "./license.js";

const MARKET_ABI = parseAbi([
  "event ShopRegistered(uint256 indexed shopId, address indexed owner, uint8 policy, string meta)",
  "event ProductListed(uint256 indexed productId, uint256 indexed shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, string cipherRef, bytes sealedKeyForService, string meta)",
  "event Purchased(uint256 indexed receiptId, uint256 indexed productId, address indexed from, uint8 userInputs, uint8 outputs, uint256 price, bytes32 buyerKey)",
]);
const PROCESSOR_ABI = parseAbi(["function ownerOf(uint256 id) view returns (address)"]);

export interface OwnedShop {
  shopId: bigint;
  policy: ShopPolicy;
}

export interface DashboardProduct {
  productId: bigint;
  shopId: bigint;
  basePrice: bigint;
  meta: string;
}

export interface DashboardSale {
  receiptId: bigint;
  productId: bigint;
  buyer: `0x${string}`;
  price: bigint;
  blockNumber: bigint;
}

export interface DashboardData {
  shops: OwnedShop[];
  products: DashboardProduct[];
  sales: DashboardSale[];
  volume: bigint;
}

/**
 * Pages a log scan in 100-block windows, resuming from this browser's cached
 * checkpoint (see eventCache.ts) instead of `fromBlock` on every call after
 * the first -- otherwise this only gets slower, forever, as more blocks pass.
 */
async function pagedEvents<T>(
  cacheKey: string,
  fromBlock: bigint,
  scan: (client: Parameters<Parameters<typeof withFallbackRpc>[0]>[0], start: bigint, end: bigint) => Promise<T[]>,
  onProgress?: (done: number, total: number) => void,
): Promise<T[]> {
  return withFallbackRpc(async (client) => {
    const latest = await client.getBlockNumber();
    return cachedScan(cacheKey, fromBlock, latest, (start0, end0) =>
      pagedConcurrent(start0, end0, 100n, 5, (start, end) => scan(client, start, end), onProgress),
    );
  });
}

export type DashboardProgress = (phase: "shops" | "products" | "sales", done: number, total: number) => void;

export async function fetchDashboard(owner: `0x${string}`, onProgress?: DashboardProgress): Promise<DashboardData> {
  const market = DEPLOYMENTS.chipshop.market.address;
  if (!market) throw new Error("ChipShopMarket is not deployed yet");
  const addr = market as `0x${string}`;
  const processor = DEPLOYMENTS.chipshop.processor.circuits as `0x${string}`;
  const deployBlock = BigInt(DEPLOYMENTS.chipshop.market.deployBlock ?? 0);

  // 1. Candidate shops this address registered.
  const registeredLogs = await pagedEvents(
    `shopsRegistered.${owner.toLowerCase()}`,
    deployBlock,
    (client, start, end) => client.getContractEvents({ address: addr, abi: MARKET_ABI, eventName: "ShopRegistered", args: { owner }, fromBlock: start, toBlock: end }),
    (done, total) => onProgress?.("shops", done, total),
  );
  const candidateIds = [...new Set(registeredLogs.map((l) => l.args.shopId).filter((x): x is bigint => x !== undefined))];

  // 2. Keep only the ones this address still owns (the NFT may have changed hands since).
  const ownershipChecks = await Promise.all(
    candidateIds.map(async (shopId) => {
      try {
        const current = await withFallbackRpc((client) =>
          client.readContract({ address: processor, abi: PROCESSOR_ABI, functionName: "ownerOf", args: [shopId] }),
        );
        return current.toLowerCase() === owner.toLowerCase() ? shopId : null;
      } catch {
        return null;
      }
    }),
  );
  const ownedIds = ownershipChecks.filter((x): x is bigint => x !== null);

  const shops: OwnedShop[] = await Promise.all(
    ownedIds.map(async (shopId) => {
      const [, policyBits] = await withFallbackRpc((client) =>
        client.readContract({
          address: addr,
          abi: parseAbi(["function shops(uint256 shopId) view returns (bool registered, uint8 policy)"]),
          functionName: "shops",
          args: [shopId],
        }),
      );
      return { shopId, policy: policyFromBits(policyBits) };
    }),
  );

  if (ownedIds.length === 0) {
    return { shops: [], products: [], sales: [], volume: 0n };
  }

  // 3. Products across all owned shops (one paged scan, filtering by any of the owned shop ids).
  // Cached by owner, not by the owned-id set -- if a shop is acquired after the first
  // scan, this won't backfill that shop's pre-acquisition history. Acceptable for now;
  // `clearCachedScan` can force a full rescan if that ever matters.
  const productLogs = await pagedEvents(
    `productsListed.${owner.toLowerCase()}`,
    deployBlock,
    (client, start, end) => client.getContractEvents({ address: addr, abi: MARKET_ABI, eventName: "ProductListed", args: { shopId: ownedIds }, fromBlock: start, toBlock: end }),
    (done, total) => onProgress?.("products", done, total),
  );
  const products: DashboardProduct[] = productLogs
    .filter((l) => l.args.productId !== undefined && l.args.shopId !== undefined)
    .map((l) => ({ productId: l.args.productId!, shopId: l.args.shopId!, basePrice: l.args.basePrice ?? 0n, meta: l.args.meta ?? "" }));
  const productIds = products.map((p) => p.productId);

  // 4. Sales across those products (one paged scan).
  const sales: DashboardSale[] = [];
  let volume = 0n;
  if (productIds.length > 0) {
    const purchaseLogs = await pagedEvents(
      `purchased.${owner.toLowerCase()}`,
      deployBlock,
      (client, start, end) => client.getContractEvents({ address: addr, abi: MARKET_ABI, eventName: "Purchased", args: { productId: productIds }, fromBlock: start, toBlock: end }),
      (done, total) => onProgress?.("sales", done, total),
    );
    for (const log of purchaseLogs) {
      const { receiptId, productId, from, price } = log.args;
      if (receiptId === undefined || productId === undefined || from === undefined || price === undefined) continue;
      sales.push({ receiptId, productId, buyer: from, price, blockNumber: log.blockNumber });
      volume += price;
    }
    sales.sort((a, b) => (b.blockNumber > a.blockNumber ? 1 : -1));
  }

  return { shops, products, sales, volume };
}

export function formatUsd0(units: bigint): string {
  return (Number(units) / 1e6).toFixed(2);
}
