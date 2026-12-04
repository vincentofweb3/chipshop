// Delivery worker core logic (CLAUDE.md §6): subscribe/poll for `Purchased`,
// open `sealedKeyForService` with DELIVERY_X25519_SK, reseal it to the
// buyer's `buyerKey`, call `deliver`. Idempotent, with a SQLite checkpoint.
//
// This module takes a `MarketClient` and never imports viem directly, so it
// is fully unit-testable against an in-memory fake market -- see
// server/test/delivery.test.ts.

import { seal, unseal } from "@chipshop/crypto";
import type { DB } from "../db/index.js";
import {
  claimReceiptForDelivery,
  getLastProcessedBlock,
  incrementProductSales,
  markDeliveryFailed,
  markDeliverySucceeded,
  markReceiptDelivered,
  setLastProcessedBlock,
  upsertReceipt,
} from "../db/index.js";
import type { MarketClient } from "./types.js";

export interface DeliveryWorkerOptions {
  db: DB;
  market: MarketClient;
  /** DELIVERY_X25519_SK -- the service's secret key, used to open sealedKeyForService. */
  deliveryServiceSecretKey: Uint8Array;
  /** Used only if no checkpoint exists yet (fresh DB) -- typically the market's deployBlock. */
  startBlock: bigint;
  log?: (msg: string) => void;
}

export interface DeliveryPollResult {
  processed: number;
  delivered: number;
  skipped: number;
  failed: number;
}

/**
 * Runs one poll cycle: fetch new `Purchased` events since the last
 * checkpoint, deliver each unprocessed one, advance the checkpoint.
 * Safe to call repeatedly/concurrently-adjacent -- `claimReceiptForDelivery`
 * is the idempotency guard (first caller to insert the row wins).
 */
export async function runDeliveryPollOnce(opts: DeliveryWorkerOptions): Promise<DeliveryPollResult> {
  const log = opts.log ?? (() => {});
  const fromBlock = getLastProcessedBlock(opts.db) ?? opts.startBlock;
  const { events, latestBlock } = await opts.market.getPurchasedSince(fromBlock);

  let delivered = 0;
  let skipped = 0;
  let failed = 0;

  for (const evt of events) {
    upsertReceipt(opts.db, {
      receiptId: evt.receiptId,
      productId: evt.productId,
      buyer: evt.buyer,
      userInputs: evt.userInputs,
      outputs: evt.outputs,
      paid: evt.price,
      paidAt: BigInt(Math.floor(Date.now() / 1000)),
      status: 1,
      buyerKey: bytesToHex(evt.buyerKey),
      blockNumber: evt.blockNumber,
    });

    const claimed = claimReceiptForDelivery(opts.db, evt.receiptId);
    if (!claimed) {
      skipped++;
      log(`receipt ${evt.receiptId}: already processed/processing, skipping`);
      continue;
    }

    try {
      const sealedForService = await opts.market.getSealedKeyForService(evt.productId);
      const contentKey = unseal(opts.deliveryServiceSecretKey, sealedForService);
      const sealedForBuyer = seal(evt.buyerKey, contentKey);
      const txHash = await opts.market.deliver(evt.receiptId, sealedForBuyer);

      markDeliverySucceeded(opts.db, evt.receiptId, txHash);
      markReceiptDelivered(opts.db, evt.receiptId, txHash);
      incrementProductSales(opts.db, evt.productId);
      delivered++;
      log(`receipt ${evt.receiptId}: delivered, tx ${txHash}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      markDeliveryFailed(opts.db, evt.receiptId, message);
      failed++;
      log(`receipt ${evt.receiptId}: delivery FAILED: ${message}`);
    }
  }

  setLastProcessedBlock(opts.db, latestBlock);
  return { processed: events.length, delivered, skipped, failed };
}

/** Starts an interval-based poll loop. Returns a stop function. */
export function startDeliveryWorker(opts: DeliveryWorkerOptions, intervalMs = 5000): () => void {
  let stopped = false;
  let inFlight = false;

  const tick = async () => {
    if (stopped || inFlight) return;
    inFlight = true;
    try {
      const result = await runDeliveryPollOnce(opts);
      if (result.processed > 0) {
        (opts.log ?? (() => {}))(
          `poll: processed=${result.processed} delivered=${result.delivered} skipped=${result.skipped} failed=${result.failed}`,
        );
      }
    } catch (err) {
      (opts.log ?? (() => {}))(`poll error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      inFlight = false;
    }
  };

  const handle = setInterval(tick, intervalMs);
  void tick(); // kick off immediately, don't wait for the first interval
  return () => {
    stopped = true;
    clearInterval(handle);
  };
}

function bytesToHex(b: Uint8Array): string {
  return `0x${Array.from(b)
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("")}`;
}
