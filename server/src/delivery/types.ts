// The delivery worker depends only on this interface, not on viem or a live
// market address -- so its core logic (unseal -> reseal -> deliver,
// idempotency, checkpointing) can be unit-tested against an in-memory fake
// today, and pointed at `createLiveMarketClient()` once workstream A ships
// ChipShopMarket and its address lands in deployments/xlayer.json.

export interface PurchasedEvent {
  receiptId: string;
  productId: string;
  buyer: string;
  userInputs: number;
  outputs: number;
  /** Decimal-string amount, USD₮0 base units (6 decimals). */
  price: string;
  buyerKey: Uint8Array; // 32 bytes
  blockNumber: bigint;
  txHash: string;
}

export interface MarketClient {
  /** Pages `Purchased` logs from `fromBlock` (inclusive) through the chain tip. */
  getPurchasedSince(fromBlock: bigint): Promise<{ events: PurchasedEvent[]; latestBlock: bigint }>;
  /** The `sealedKeyForService` recorded in the product's `ProductListed` log. */
  getSealedKeyForService(productId: string): Promise<Uint8Array>;
  /** Calls `deliver(receiptId, sealedKey)`; returns the tx hash. */
  deliver(receiptId: string, sealedKey: Uint8Array): Promise<string>;
}
