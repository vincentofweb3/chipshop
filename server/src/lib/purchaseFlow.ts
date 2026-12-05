// Shared "submit a gasless purchase and wait for delivery" logic, used by
// both POST /api/relay/buy and the x402 settle path (GET /x402/products/:id
// with an X-PAYMENT header) -- CLAUDE.md §4, §6. Kept in one place so the
// nonce-recompute safety check (never trust a client-supplied nonce) and the
// 100-block eth_getLogs paging limit (see liveMarketClient.ts) only have one
// implementation to get right.

import { getContractEvents } from "viem/actions";
import { decodeEventLog, type Address, type Hex } from "viem";
import { chipShopMarketAbi } from "../abi/market.js";
import { computeBuyNonce } from "./buyNonce.js";
import { getRelayerWalletClient, publicClient } from "./chain.js";
import { cacheProductListing, getCachedProductListing, openDb, type DB } from "../db/index.js";

// Lazily opened so this module works whether it's reached through the main
// server process (which already has a `db` from index.ts) or standalone,
// e.g. the MCP stdio entrypoint, which never constructs one of its own.
let dbSingleton: DB | undefined;
function sharedDb(): DB {
  dbSingleton ??= openDb();
  return dbSingleton;
}

const LOG_WINDOW = 100n;

export interface SubmitBuyParams {
  market: Address;
  productId: bigint;
  userInputs: number;
  buyerKey: Hex;
  from: Address;
  value: bigint;
  validAfter: bigint;
  validBefore: bigint;
  salt: Hex;
  v: number;
  r: Hex;
  s: Hex;
}

/** Recomputes the binding nonce independently, then submits via the relayer. Never trusts a client-supplied nonce. */
export async function submitBuyWithAuthorization(p: SubmitBuyParams): Promise<{ txHash: Hex; nonce: Hex }> {
  const nonce = computeBuyNonce(p.market, p.productId, p.userInputs, p.buyerKey, p.salt);
  const wallet = getRelayerWalletClient();
  const { request } = await publicClient.simulateContract({
    address: p.market,
    abi: chipShopMarketAbi,
    functionName: "buyWithAuthorization",
    args: [p.productId, p.userInputs, p.buyerKey, p.from, p.value, p.validAfter, p.validBefore, p.salt, p.v, p.r, p.s],
    account: wallet.account,
  });
  const txHash = await wallet.writeContract(request);
  return { txHash, nonce };
}

/** Waits for the buy tx, decodes its Purchased log, and returns the new receiptId + the block it landed in. */
export async function waitForReceiptId(txHash: Hex): Promise<{ receiptId: bigint; blockNumber: bigint }> {
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  for (const log of receipt.logs) {
    try {
      const decoded = decodeEventLog({ abi: chipShopMarketAbi, data: log.data, topics: log.topics, eventName: "Purchased" });
      if (decoded.args.receiptId !== undefined) {
        return { receiptId: decoded.args.receiptId, blockNumber: receipt.blockNumber };
      }
    } catch {
      continue;
    }
  }
  throw new Error(`Purchased event not found in tx ${txHash}`);
}

/**
 * Polls receipts() until delivered (or refunded), then scans forward from
 * the purchase block for the matching Delivered log to recover the sealed
 * key. Scoped to a narrow block range (from the purchase onward) rather
 * than the whole deploy history, since delivery normally lands in seconds.
 */
export async function waitForDelivery(
  market: Address,
  receiptId: bigint,
  fromBlock: bigint,
  timeoutMs = 120_000,
): Promise<{ sealedKey: Hex }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const [, , , , , , status] = await publicClient.readContract({
      address: market,
      abi: chipShopMarketAbi,
      functionName: "receipts",
      args: [receiptId],
    });
    if (status === 3) throw new Error(`receipt ${receiptId} was refunded instead of delivered`);
    if (status === 2) {
      const latest = await publicClient.getBlockNumber();
      for (let start = fromBlock; start <= latest; start += LOG_WINDOW) {
        const end = start + LOG_WINDOW - 1n > latest ? latest : start + LOG_WINDOW - 1n;
        const logs = await getContractEvents(publicClient, {
          address: market,
          abi: chipShopMarketAbi,
          eventName: "Delivered",
          args: { receiptId },
          fromBlock: start,
          toBlock: end,
        });
        if (logs.length > 0) {
          const sealedKey = logs[logs.length - 1]!.args.sealedKey;
          if (!sealedKey) throw new Error(`Delivered log for receipt ${receiptId} missing sealedKey`);
          return { sealedKey };
        }
      }
      throw new Error(`receipt ${receiptId} is delivered but its Delivered log wasn't found from block ${fromBlock}`);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`receipt ${receiptId} was not delivered within ${timeoutMs}ms`);
}

/**
 * Scans ProductListed for a given productId -- the sealed key and cipherRef
 * only ever live in this log, never in contract storage. ProductListed is
 * immutable once emitted, so a hit is cached in SQLite permanently; without
 * this, every single delivery and every x402 settle call re-scanned from
 * deployBlock (tens of thousands of blocks, ~900 paged RPC calls), which
 * alone cost about a minute of extra delivery latency -- see
 * docs/ADDRESSES.md for the real measurement.
 */
export async function getProductListing(
  market: Address,
  productId: bigint,
  deployBlock: bigint,
): Promise<{ cipherRef: string; sealedKeyForService: Hex; meta: string }> {
  const cached = getCachedProductListing(sharedDb(), productId.toString());
  if (cached) return { cipherRef: cached.cipherRef, sealedKeyForService: cached.sealedKeyForService as Hex, meta: cached.meta };

  const latest = await publicClient.getBlockNumber();
  for (let start = deployBlock; start <= latest; start += LOG_WINDOW) {
    const end = start + LOG_WINDOW - 1n > latest ? latest : start + LOG_WINDOW - 1n;
    const logs = await getContractEvents(publicClient, {
      address: market,
      abi: chipShopMarketAbi,
      eventName: "ProductListed",
      fromBlock: start,
      toBlock: end,
      args: { productId },
    });
    if (logs.length > 0) {
      const log = logs[logs.length - 1]!;
      const last = log.args;
      if (!last.cipherRef || !last.sealedKeyForService) throw new Error(`ProductListed log for ${productId} missing fields`);
      const listing = { cipherRef: last.cipherRef, sealedKeyForService: last.sealedKeyForService, meta: last.meta ?? "" };
      cacheProductListing(sharedDb(), productId.toString(), { ...listing, foundAtBlock: log.blockNumber });
      return listing;
    }
  }
  throw new Error(`no ProductListed log found for productId ${productId}`);
}
