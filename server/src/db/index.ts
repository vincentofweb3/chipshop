import Database from "better-sqlite3";
import path from "node:path";
import { mkdirSync } from "node:fs";
import { REPO_ROOT } from "../lib/env.js";
import { SCHEMA_SQL } from "./schema.js";

export type DB = Database.Database;

export const DEFAULT_DB_PATH = path.join(REPO_ROOT, "server", "data", "chipshop.sqlite");

export function openDb(filePath: string = DEFAULT_DB_PATH): DB {
  if (filePath !== ":memory:") {
    mkdirSync(path.dirname(filePath), { recursive: true });
  }
  const db = new Database(filePath);
  db.pragma("journal_mode = WAL");
  db.exec(SCHEMA_SQL);
  return db;
}

export function healthCheck(db: DB): boolean {
  try {
    return db.prepare("SELECT 1 AS ok").get() !== undefined;
  } catch {
    return false;
  }
}

// --- sync_state -------------------------------------------------------

export function getSyncState(db: DB, key: string): string | undefined {
  const row = db.prepare("SELECT value FROM sync_state WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value;
}

export function setSyncState(db: DB, key: string, value: string): void {
  db.prepare(
    "INSERT INTO sync_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run(key, value);
}

export function getLastProcessedBlock(db: DB): bigint | undefined {
  const v = getSyncState(db, "last_processed_block");
  return v === undefined ? undefined : BigInt(v);
}

export function setLastProcessedBlock(db: DB, block: bigint): void {
  setSyncState(db, "last_processed_block", block.toString());
}

// --- shops / products / receipts (chain-log cache) ---------------------

export interface ShopRow {
  shopId: string;
  owner: string;
  policy: number;
  meta: string;
  blockNumber: bigint;
  txHash: string;
}

export function upsertShop(db: DB, s: ShopRow): void {
  db.prepare(
    `INSERT INTO shops (shop_id, owner, policy, meta, block_number, tx_hash)
     VALUES (@shopId, @owner, @policy, @meta, @blockNumber, @txHash)
     ON CONFLICT(shop_id) DO UPDATE SET
       owner = excluded.owner, policy = excluded.policy, meta = excluded.meta,
       block_number = excluded.block_number, tx_hash = excluded.tx_hash`,
  ).run({ ...s, blockNumber: s.blockNumber.toString() });
}

export interface ProductRow {
  productId: string;
  shopId: string;
  basePrice: string;
  plainSha256: string;
  cipherSha256: string;
  cipherRef: string;
  meta: string;
  active: boolean;
  sales: number;
  blockNumber: bigint;
  txHash: string;
}

export function upsertProduct(db: DB, p: ProductRow): void {
  db.prepare(
    `INSERT INTO products (product_id, shop_id, base_price, plain_sha256, cipher_sha256, cipher_ref, meta, active, sales, block_number, tx_hash)
     VALUES (@productId, @shopId, @basePrice, @plainSha256, @cipherSha256, @cipherRef, @meta, @active, @sales, @blockNumber, @txHash)
     ON CONFLICT(product_id) DO UPDATE SET
       shop_id = excluded.shop_id, base_price = excluded.base_price,
       plain_sha256 = excluded.plain_sha256, cipher_sha256 = excluded.cipher_sha256,
       cipher_ref = excluded.cipher_ref, meta = excluded.meta,
       active = excluded.active, block_number = excluded.block_number, tx_hash = excluded.tx_hash`,
  ).run({ ...p, active: p.active ? 1 : 0, blockNumber: p.blockNumber.toString() });
}

export function setProductActive(db: DB, productId: string, active: boolean): void {
  db.prepare("UPDATE products SET active = ? WHERE product_id = ?").run(active ? 1 : 0, productId);
}

export function incrementProductSales(db: DB, productId: string): void {
  db.prepare("UPDATE products SET sales = sales + 1 WHERE product_id = ?").run(productId);
}

export interface ReceiptRow {
  receiptId: string;
  productId: string;
  buyer: string;
  userInputs: number;
  outputs: number;
  paid: string;
  paidAt: bigint;
  status: 1 | 2 | 3;
  buyerKey: string;
  blockNumber: bigint;
}

export function upsertReceipt(db: DB, r: ReceiptRow): void {
  db.prepare(
    `INSERT INTO receipts (receipt_id, product_id, buyer, user_inputs, outputs, paid, paid_at, status, buyer_key, block_number)
     VALUES (@receiptId, @productId, @buyer, @userInputs, @outputs, @paid, @paidAt, @status, @buyerKey, @blockNumber)
     ON CONFLICT(receipt_id) DO UPDATE SET status = excluded.status`,
  ).run({ ...r, paidAt: r.paidAt.toString(), blockNumber: r.blockNumber.toString() });
}

export function markReceiptDelivered(db: DB, receiptId: string, txHash: string): void {
  db.prepare("UPDATE receipts SET status = 2, delivered_tx_hash = ? WHERE receipt_id = ?").run(
    txHash,
    receiptId,
  );
}

export function getProduct(db: DB, productId: string): ProductRow | undefined {
  const row = db.prepare("SELECT * FROM products WHERE product_id = ?").get(productId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return undefined;
  return {
    productId: row.product_id as string,
    shopId: row.shop_id as string,
    basePrice: row.base_price as string,
    plainSha256: row.plain_sha256 as string,
    cipherSha256: row.cipher_sha256 as string,
    cipherRef: row.cipher_ref as string,
    meta: row.meta as string,
    active: Boolean(row.active),
    sales: row.sales as number,
    blockNumber: BigInt(row.block_number as string),
    txHash: row.tx_hash as string,
  };
}

// --- delivery worker idempotency ----------------------------------------

export type DeliveryStatus = "processing" | "delivered" | "failed";

/** Returns true if THIS call claimed the receipt for processing (i.e. it was not already claimed). */
export function claimReceiptForDelivery(db: DB, receiptId: string): boolean {
  const result = db
    .prepare(
      "INSERT INTO delivery_processed (receipt_id, status, updated_at) VALUES (?, 'processing', ?) ON CONFLICT(receipt_id) DO NOTHING",
    )
    .run(receiptId, Date.now());
  return result.changes === 1;
}

export function getDeliveryStatus(db: DB, receiptId: string): DeliveryStatus | undefined {
  const row = db.prepare("SELECT status FROM delivery_processed WHERE receipt_id = ?").get(receiptId) as
    | { status: DeliveryStatus }
    | undefined;
  return row?.status;
}

export function markDeliverySucceeded(db: DB, receiptId: string, txHash: string): void {
  db.prepare(
    "UPDATE delivery_processed SET status = 'delivered', delivered_tx_hash = ?, updated_at = ? WHERE receipt_id = ?",
  ).run(txHash, Date.now(), receiptId);
}

export function markDeliveryFailed(db: DB, receiptId: string, error: string): void {
  db.prepare(
    "UPDATE delivery_processed SET status = 'failed', error = ?, updated_at = ? WHERE receipt_id = ?",
  ).run(error, Date.now(), receiptId);
}

// --- rate limiting --------------------------------------------------------

/** Returns true (and increments) if `address` is still under `maxPerDay` for today (UTC); false if already at the cap. */
/** Read-only: true if `address` has not yet used up its daily quota. Does not record anything -- use this to fail fast before doing real on-chain work, and call `incrementRateLimit` only once that work actually succeeds, so a failed attempt (RPC hiccup, relayer out of gas, etc.) never burns the user's quota for nothing. */
export function hasRateLimitRemaining(db: DB, address: string, maxPerDay: number, now = new Date()): boolean {
  const day = now.toISOString().slice(0, 10); // YYYY-MM-DD, UTC
  const addr = address.toLowerCase();
  const row = db.prepare("SELECT count FROM rate_limits WHERE address = ? AND day = ?").get(addr, day) as
    | { count: number }
    | undefined;
  return (row?.count ?? 0) < maxPerDay;
}

/** Call only after the gated action has actually succeeded. */
export function incrementRateLimit(db: DB, address: string, now = new Date()): void {
  const day = now.toISOString().slice(0, 10); // YYYY-MM-DD, UTC
  const addr = address.toLowerCase();
  db.prepare(
    `INSERT INTO rate_limits (address, day, count) VALUES (?, ?, 1)
     ON CONFLICT(address, day) DO UPDATE SET count = count + 1`,
  ).run(addr, day);
}

/** @deprecated kept only for any external callers -- prefer hasRateLimitRemaining + incrementRateLimit so failures don't burn quota. */
export function checkAndIncrementRateLimit(db: DB, address: string, maxPerDay: number, now = new Date()): boolean {
  if (!hasRateLimitRemaining(db, address, maxPerDay, now)) return false;
  incrementRateLimit(db, address, now);
  return true;
}

// --- sponsor signature replay protection -----------------------------------

/** Returns true if this (owner, salt) pair was not previously used (and records it as used). */
export function claimSponsorSalt(db: DB, owner: string, salt: string): boolean {
  const result = db
    .prepare(
      "INSERT INTO sponsor_salts (owner, salt, used_at) VALUES (?, ?, ?) ON CONFLICT(owner, salt) DO NOTHING",
    )
    .run(owner.toLowerCase(), salt.toLowerCase(), Date.now());
  return result.changes === 1;
}

// --- product listing cache (ProductListed is immutable once emitted) ------

export interface ProductListingCacheRow {
  cipherRef: string;
  sealedKeyForService: string;
  meta: string;
  foundAtBlock: bigint;
}

export function getCachedProductListing(db: DB, productId: string): ProductListingCacheRow | undefined {
  const row = db.prepare("SELECT * FROM product_listing_cache WHERE product_id = ?").get(productId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return undefined;
  return {
    cipherRef: row.cipher_ref as string,
    sealedKeyForService: row.sealed_key_for_service as string,
    meta: row.meta as string,
    foundAtBlock: BigInt(row.found_at_block as string),
  };
}

export function cacheProductListing(db: DB, productId: string, listing: ProductListingCacheRow): void {
  db.prepare(
    `INSERT INTO product_listing_cache (product_id, cipher_ref, sealed_key_for_service, meta, found_at_block)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(product_id) DO NOTHING`,
  ).run(productId, listing.cipherRef, listing.sealedKeyForService, listing.meta, listing.foundAtBlock.toString());
}
