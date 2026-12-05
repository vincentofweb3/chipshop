// SQLite schema for cached chain reads (shops/products/receipts) and the
// delivery worker's checkpoint/idempotency state. CLAUDE.md §6: "Reads such
// as product lists come from chain logs ... and are cached in SQLite."
//
// IDs (shopId/productId/receiptId) are uint256 on chain -- stored as TEXT
// (decimal string) to avoid JS number precision loss. Money amounts (paid,
// basePrice) are likewise stored as TEXT decimal strings.

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS shops (
  shop_id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  policy INTEGER NOT NULL,
  meta TEXT NOT NULL DEFAULT '',
  block_number INTEGER NOT NULL,
  tx_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  product_id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  base_price TEXT NOT NULL,
  plain_sha256 TEXT NOT NULL,
  cipher_sha256 TEXT NOT NULL,
  cipher_ref TEXT NOT NULL,
  meta TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  sales INTEGER NOT NULL DEFAULT 0,
  block_number INTEGER NOT NULL,
  tx_hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_products_shop ON products(shop_id);

CREATE TABLE IF NOT EXISTS receipts (
  receipt_id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  buyer TEXT NOT NULL,
  user_inputs INTEGER NOT NULL,
  outputs INTEGER NOT NULL,
  paid TEXT NOT NULL,
  paid_at INTEGER NOT NULL,
  status INTEGER NOT NULL, -- 1 escrow, 2 delivered, 3 refunded
  buyer_key TEXT NOT NULL,
  delivered_tx_hash TEXT,
  block_number INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_receipts_product ON receipts(product_id);
CREATE INDEX IF NOT EXISTS idx_receipts_buyer ON receipts(buyer);

-- Delivery worker idempotency: one row per receipt we have successfully
-- delivered (or are actively processing), so a re-poll of the same
-- Purchased log never calls deliver() twice.
CREATE TABLE IF NOT EXISTS delivery_processed (
  receipt_id TEXT PRIMARY KEY,
  status TEXT NOT NULL, -- 'processing' | 'delivered' | 'failed'
  delivered_tx_hash TEXT,
  error TEXT,
  updated_at INTEGER NOT NULL
);

-- Generic key/value checkpoint store (e.g. 'last_processed_block').
CREATE TABLE IF NOT EXISTS sync_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- POST /api/shops/sponsor rate limiting: 2 per address per day.
CREATE TABLE IF NOT EXISTS rate_limits (
  address TEXT NOT NULL,
  day TEXT NOT NULL, -- YYYY-MM-DD (UTC)
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (address, day)
);

-- Replay protection for /api/shops/sponsor's EIP-712 CreateShop signatures:
-- each (owner, salt) pair may be used once.
CREATE TABLE IF NOT EXISTS sponsor_salts (
  owner TEXT NOT NULL,
  salt TEXT NOT NULL,
  used_at INTEGER NOT NULL,
  PRIMARY KEY (owner, salt)
);

-- ProductListed is immutable once emitted, so this cache never goes stale --
-- it exists purely to stop the delivery worker and the x402 settle path
-- from re-scanning ProductListed logs from the deploy block on every single
-- purchase (that scan alone, at ~90k blocks / 100-per-page, was adding a
-- full minute to delivery -- see docs/ADDRESSES.md).
CREATE TABLE IF NOT EXISTS product_listing_cache (
  product_id TEXT PRIMARY KEY,
  cipher_ref TEXT NOT NULL,
  sealed_key_for_service TEXT NOT NULL,
  meta TEXT NOT NULL,
  found_at_block INTEGER NOT NULL
);
`;
