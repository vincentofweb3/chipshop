import { describe, expect, it } from "vitest";
import {
  cacheProductListing,
  checkAndIncrementRateLimit,
  claimReceiptForDelivery,
  claimSponsorSalt,
  getCachedProductListing,
  getDeliveryStatus,
  getLastProcessedBlock,
  getProduct,
  healthCheck,
  markDeliveryFailed,
  markDeliverySucceeded,
  openDb,
  setLastProcessedBlock,
  upsertProduct,
  upsertReceipt,
  upsertShop,
} from "../src/db/index.js";

function freshDb() {
  return openDb(":memory:");
}

describe("db schema + health", () => {
  it("opens an in-memory db and reports healthy", () => {
    const db = freshDb();
    expect(healthCheck(db)).toBe(true);
  });
});

describe("sync_state checkpoint", () => {
  it("is undefined before first write, then round-trips a bigint block number", () => {
    const db = freshDb();
    expect(getLastProcessedBlock(db)).toBeUndefined();
    setLastProcessedBlock(db, 123456789012345n);
    expect(getLastProcessedBlock(db)).toBe(123456789012345n);
  });
});

describe("shops/products/receipts cache", () => {
  it("upserts a shop, product and receipt, and reads the product back", () => {
    const db = freshDb();
    upsertShop(db, { shopId: "1", owner: "0xabc", policy: 7, meta: "m", blockNumber: 100n, txHash: "0xaa" });
    upsertProduct(db, {
      productId: "10",
      shopId: "1",
      basePrice: "1000000",
      plainSha256: "0x" + "11".repeat(32),
      cipherSha256: "0x" + "22".repeat(32),
      cipherRef: "deweb:c1/files/x.bin",
      meta: "p",
      active: true,
      sales: 0,
      blockNumber: 101n,
      txHash: "0xbb",
    });
    upsertReceipt(db, {
      receiptId: "100",
      productId: "10",
      buyer: "0xdef",
      userInputs: 5,
      outputs: 0xdf,
      paid: "5000000",
      paidAt: 1700000000n,
      status: 1,
      buyerKey: "0x" + "33".repeat(32),
      blockNumber: 102n,
    });

    const product = getProduct(db, "10");
    expect(product?.shopId).toBe("1");
    expect(product?.basePrice).toBe("1000000");
    expect(product?.active).toBe(true);
    expect(product?.blockNumber).toBe(101n);
  });

  it("upsertProduct is idempotent (re-running with the same id updates, not duplicates)", () => {
    const db = freshDb();
    const base = {
      productId: "10",
      shopId: "1",
      basePrice: "1000000",
      plainSha256: "0x" + "11".repeat(32),
      cipherSha256: "0x" + "22".repeat(32),
      cipherRef: "deweb:c1/files/x.bin",
      meta: "p",
      active: true,
      sales: 0,
      blockNumber: 101n,
      txHash: "0xbb",
    };
    upsertProduct(db, base);
    upsertProduct(db, { ...base, basePrice: "2000000" });
    const rows = db.prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number };
    expect(rows.n).toBe(1);
    expect(getProduct(db, "10")?.basePrice).toBe("2000000");
  });
});

describe("delivery idempotency", () => {
  it("claimReceiptForDelivery only returns true for the first caller", () => {
    const db = freshDb();
    expect(claimReceiptForDelivery(db, "r1")).toBe(true);
    expect(claimReceiptForDelivery(db, "r1")).toBe(false);
    expect(getDeliveryStatus(db, "r1")).toBe("processing");
  });

  it("markDeliverySucceeded / markDeliveryFailed update status", () => {
    const db = freshDb();
    claimReceiptForDelivery(db, "r2");
    markDeliverySucceeded(db, "r2", "0xtxhash");
    expect(getDeliveryStatus(db, "r2")).toBe("delivered");

    claimReceiptForDelivery(db, "r3");
    markDeliveryFailed(db, "r3", "boom");
    expect(getDeliveryStatus(db, "r3")).toBe("failed");
  });
});

describe("rate limiting", () => {
  it("allows up to maxPerDay, then rejects, and is per-address", () => {
    const db = freshDb();
    const day = new Date("2026-12-03T10:00:00Z");
    expect(checkAndIncrementRateLimit(db, "0xAAA", 2, day)).toBe(true);
    expect(checkAndIncrementRateLimit(db, "0xAAA", 2, day)).toBe(true);
    expect(checkAndIncrementRateLimit(db, "0xAAA", 2, day)).toBe(false);
    // Different address is unaffected.
    expect(checkAndIncrementRateLimit(db, "0xBBB", 2, day)).toBe(true);
  });

  it("resets on a new UTC day", () => {
    const db = freshDb();
    const day1 = new Date("2026-12-03T23:59:00Z");
    const day2 = new Date("2026-12-04T00:01:00Z");
    expect(checkAndIncrementRateLimit(db, "0xAAA", 1, day1)).toBe(true);
    expect(checkAndIncrementRateLimit(db, "0xAAA", 1, day1)).toBe(false);
    expect(checkAndIncrementRateLimit(db, "0xAAA", 1, day2)).toBe(true);
  });
});

describe("sponsor salt replay protection", () => {
  it("claimSponsorSalt returns true once, then false for the same (owner, salt)", () => {
    const db = freshDb();
    expect(claimSponsorSalt(db, "0xAAA", "0xsalt1")).toBe(true);
    expect(claimSponsorSalt(db, "0xAAA", "0xsalt1")).toBe(false);
    // Different salt, or different owner, is independent.
    expect(claimSponsorSalt(db, "0xAAA", "0xsalt2")).toBe(true);
    expect(claimSponsorSalt(db, "0xBBB", "0xsalt1")).toBe(true);
  });
});

describe("product listing cache", () => {
  it("is empty before the first write, then round-trips", () => {
    const db = freshDb();
    expect(getCachedProductListing(db, "1")).toBeUndefined();
    cacheProductListing(db, "1", {
      cipherRef: "deweb:0xcontainer/files/abc.bin",
      sealedKeyForService: "0xdeadbeef",
      meta: "my product",
      foundAtBlock: 77633956n,
    });
    expect(getCachedProductListing(db, "1")).toEqual({
      cipherRef: "deweb:0xcontainer/files/abc.bin",
      sealedKeyForService: "0xdeadbeef",
      meta: "my product",
      foundAtBlock: 77633956n,
    });
  });

  it("never overwrites a cached entry -- ProductListed is immutable, so the first find wins", () => {
    const db = freshDb();
    cacheProductListing(db, "1", { cipherRef: "a", sealedKeyForService: "b", meta: "c", foundAtBlock: 1n });
    cacheProductListing(db, "1", { cipherRef: "x", sealedKeyForService: "y", meta: "z", foundAtBlock: 2n });
    expect(getCachedProductListing(db, "1")?.cipherRef).toBe("a");
  });

  it("is independent per productId", () => {
    const db = freshDb();
    cacheProductListing(db, "1", { cipherRef: "a", sealedKeyForService: "b", meta: "c", foundAtBlock: 1n });
    expect(getCachedProductListing(db, "2")).toBeUndefined();
  });
});
