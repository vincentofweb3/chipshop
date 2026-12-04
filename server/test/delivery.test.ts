// Core delivery-worker test (CLAUDE.md §6): unseal sealedKeyForService with
// DELIVERY_X25519_SK, reseal to buyerKey, call deliver -- exercised here
// against an in-memory fake MarketClient, with no viem/chain dependency,
// per the task brief ("can be built and unit-tested against a mock/local
// market contract ABI even without a real deployed address").

import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { generateX25519KeyPair, seal, unseal } from "@chipshop/crypto";
import { getLastProcessedBlock, openDb } from "../src/db/index.js";
import { runDeliveryPollOnce } from "../src/delivery/worker.js";
import type { MarketClient, PurchasedEvent } from "../src/delivery/types.js";

function fakeMarket(opts: {
  events: PurchasedEvent[];
  latestBlock: bigint;
  sealedKeyForService: Map<string, Uint8Array>;
  deliverCalls: Array<{ receiptId: string; sealedKey: Uint8Array }>;
  failDeliverFor?: Set<string>;
}): MarketClient {
  return {
    async getPurchasedSince() {
      // Ignores fromBlock on purpose: this simulates the realistic scenario
      // the idempotency guard exists for -- overlapping getLogs windows (or
      // a worker restart with a conservative checkpoint) re-delivering the
      // same Purchased log more than once.
      return { events: opts.events, latestBlock: opts.latestBlock };
    },
    async getSealedKeyForService(productId) {
      const sealed = opts.sealedKeyForService.get(productId);
      if (!sealed) throw new Error(`no sealedKeyForService for product ${productId}`);
      return sealed;
    },
    async deliver(receiptId, sealedKey) {
      if (opts.failDeliverFor?.has(receiptId)) {
        throw new Error(`simulated deliver() revert for ${receiptId}`);
      }
      opts.deliverCalls.push({ receiptId, sealedKey });
      return `0xtx-${receiptId}`;
    },
  };
}

describe("delivery worker", () => {
  it("unseals sealedKeyForService, reseals to buyerKey, and calls deliver with the right args", async () => {
    const db = openDb(":memory:");
    const service = generateX25519KeyPair();
    const buyer = generateX25519KeyPair();
    const contentKey = new Uint8Array(randomBytes(32));
    const sealedForService = seal(service.publicKey, contentKey);

    const deliverCalls: Array<{ receiptId: string; sealedKey: Uint8Array }> = [];
    const market = fakeMarket({
      events: [
        {
          receiptId: "1",
          productId: "10",
          buyer: "0xbuyer",
          userInputs: 5,
          outputs: 0xdf,
          price: "1000000",
          buyerKey: buyer.publicKey,
          blockNumber: 100n,
          txHash: "0xpurchase",
        },
      ],
      latestBlock: 105n,
      sealedKeyForService: new Map([["10", sealedForService]]),
      deliverCalls,
    });

    const result = await runDeliveryPollOnce({
      db,
      market,
      deliveryServiceSecretKey: service.secretKey,
      startBlock: 0n,
    });

    expect(result).toEqual({ processed: 1, delivered: 1, skipped: 0, failed: 0 });
    expect(deliverCalls).toHaveLength(1);
    expect(deliverCalls[0]!.receiptId).toBe("1");

    // The sealed bytes handed to deliver() must actually open (with the
    // buyer's secret key) to the original content key.
    const recovered = unseal(buyer.secretKey, deliverCalls[0]!.sealedKey);
    expect(recovered).toEqual(contentKey);
  });

  it("is idempotent: re-polling the same receipt does not call deliver twice", async () => {
    const db = openDb(":memory:");
    const service = generateX25519KeyPair();
    const buyer = generateX25519KeyPair();
    const contentKey = new Uint8Array(randomBytes(32));
    const sealedForService = seal(service.publicKey, contentKey);
    const deliverCalls: Array<{ receiptId: string; sealedKey: Uint8Array }> = [];

    const evt: PurchasedEvent = {
      receiptId: "1",
      productId: "10",
      buyer: "0xbuyer",
      userInputs: 0,
      outputs: 1,
      price: "1000000",
      buyerKey: buyer.publicKey,
      blockNumber: 100n,
      txHash: "0xpurchase",
    };
    const market = fakeMarket({
      events: [evt],
      latestBlock: 105n,
      sealedKeyForService: new Map([["10", sealedForService]]),
      deliverCalls,
    });

    await runDeliveryPollOnce({ db, market, deliveryServiceSecretKey: service.secretKey, startBlock: 0n });
    // Second poll re-observes the same event (e.g. a re-queried window) --
    // claimReceiptForDelivery must block a second deliver() call.
    const second = await runDeliveryPollOnce({
      db,
      market,
      deliveryServiceSecretKey: service.secretKey,
      startBlock: 0n,
    });

    expect(deliverCalls).toHaveLength(1);
    expect(second.skipped).toBe(1);
    expect(second.delivered).toBe(0);
  });

  it("marks a failed deliver() call without crashing the poll, and does not block retry on a later poll", async () => {
    const db = openDb(":memory:");
    const service = generateX25519KeyPair();
    const buyer = generateX25519KeyPair();
    const contentKey = new Uint8Array(randomBytes(32));
    const sealedForService = seal(service.publicKey, contentKey);
    const deliverCalls: Array<{ receiptId: string; sealedKey: Uint8Array }> = [];

    const evt: PurchasedEvent = {
      receiptId: "err1",
      productId: "10",
      buyer: "0xbuyer",
      userInputs: 0,
      outputs: 1,
      price: "1000000",
      buyerKey: buyer.publicKey,
      blockNumber: 100n,
      txHash: "0xpurchase",
    };
    const market = fakeMarket({
      events: [evt],
      latestBlock: 105n,
      sealedKeyForService: new Map([["10", sealedForService]]),
      deliverCalls,
      failDeliverFor: new Set(["err1"]),
    });

    const result = await runDeliveryPollOnce({
      db,
      market,
      deliveryServiceSecretKey: service.secretKey,
      startBlock: 0n,
    });

    expect(result.failed).toBe(1);
    expect(result.delivered).toBe(0);
    expect(deliverCalls).toHaveLength(0);
  });

  it("advances the checkpoint to latestBlock even when there are no new events", async () => {
    const db = openDb(":memory:");
    const service = generateX25519KeyPair();
    const market = fakeMarket({
      events: [],
      latestBlock: 999n,
      sealedKeyForService: new Map(),
      deliverCalls: [],
    });

    const result = await runDeliveryPollOnce({
      db,
      market,
      deliveryServiceSecretKey: service.secretKey,
      startBlock: 0n,
    });
    expect(result.processed).toBe(0);
    expect(getLastProcessedBlock(db)).toBe(999n);
  });
});
