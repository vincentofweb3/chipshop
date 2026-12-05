// Client-side checkpoint cache for the slow paged log scans (product.ts,
// storefront.ts, dashboard.ts, verify.ts): this RPC caps eth_getLogs at 100
// blocks, so a full history scan from deployBlock only gets slower as more
// blocks pass, forever, with nothing to show for a repeat visit. Same idea
// as the server's SQLite checkpoint (server/src/db/index.ts) -- just
// per-browser instead of shared, since there's no public indexed endpoint
// yet. Scans from the cached point forward, not from deployBlock, on every
// call after the first.

const PREFIX = "chipshop.eventCache.v1.";

interface CacheEntry<T> {
  lastBlock: string; // bigint as string, localStorage is string-only
  items: T[];
}

function load<T>(key: string): CacheEntry<T> | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as CacheEntry<T>) : null;
  } catch {
    return null; // private browsing, quota, or corrupt entry -- just rescan from scratch
  }
}

function save<T>(key: string, entry: CacheEntry<T>): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(entry));
  } catch {
    // storage full or unavailable -- the scan result is still returned to the caller,
    // it just won't be cached for next time
  }
}

/**
 * Runs `scanFrom(fromBlock)` starting from the cached checkpoint (if any)
 * instead of `defaultFromBlock`, merges the new items with the cached ones,
 * and saves the new checkpoint. `latestBlock` is passed in by the caller
 * (one getBlockNumber call shared across every cached scan in a page,
 * rather than one per cache).
 */
export async function cachedScan<T>(
  key: string,
  defaultFromBlock: bigint,
  latestBlock: bigint,
  scanFrom: (fromBlock: bigint, toBlock: bigint) => Promise<T[]>,
): Promise<T[]> {
  const cached = load<T>(key);
  const fromBlock = cached ? BigInt(cached.lastBlock) + 1n : defaultFromBlock;
  const priorItems = cached?.items ?? [];
  if (fromBlock > latestBlock) return priorItems;

  const newItems = await scanFrom(fromBlock, latestBlock);
  const merged = [...priorItems, ...newItems];
  save(key, { lastBlock: latestBlock.toString(), items: merged });
  return merged;
}

/**
 * For a single immutable fact found by scanning forward (e.g. one product's
 * `ProductListed` log -- it's written once and never changes): cache the
 * result forever once found, so a repeat visit is instant instead of
 * rescanning from scratch. Only caches a non-null result.
 */
export async function cachedLookup<T>(key: string, find: () => Promise<T | null>): Promise<T | null> {
  const cached = load<T>(key);
  if (cached) return cached.items[0] ?? null;
  const result = await find();
  if (result !== null) save(key, { lastBlock: "0", items: [result] });
  return result;
}

/** Clears one cached scan -- useful if a page needs to force a full rescan. */
export function clearCachedScan(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    // ignore
  }
}
