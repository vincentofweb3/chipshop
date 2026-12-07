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

/**
 * Chunks [start0, end0] into `chunk`-sized ranges and fetches them with
 * `concurrency` requests in flight at once, instead of one at a time. A
 * cold scan from the deploy block can need thousands of 100-block chunks
 * (this RPC's eth_getLogs cap) -- awaiting them sequentially was the real
 * reason a first-ever Dashboard/Library load could take several minutes,
 * and only getting slower as more blocks pass. Order is preserved in the
 * returned array regardless of which chunk resolves first.
 *
 * This RPC rate-limits aggressively under concurrency -- measured against
 * the live endpoint, concurrency 10 made over half the requests come back
 * `429 over rate limit`, and even concurrency 5 saw a handful. Each chunk
 * fetch is retried with exponential backoff (plus jitter) so a rate-limited
 * chunk recovers instead of throwing and failing the whole scan; callers
 * should still pass a modest concurrency (5 is the tested-safe default used
 * everywhere this is called).
 */
async function fetchWithRetry<T>(
  fetchRange: (start: bigint, end: bigint) => Promise<T>,
  start: bigint,
  end: bigint,
  maxAttempts = 6,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetchRange(start, end);
    } catch (err) {
      if (attempt >= maxAttempts) throw err;
      const delay = Math.min(300 * 2 ** (attempt - 1), 8000) + Math.random() * 200;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

export async function pagedConcurrent<T>(
  start0: bigint,
  end0: bigint,
  chunk: bigint,
  concurrency: number,
  fetchRange: (start: bigint, end: bigint) => Promise<T[]>,
  onProgress?: (done: number, total: number) => void,
): Promise<T[]> {
  const ranges: [bigint, bigint][] = [];
  for (let start = start0; start <= end0; start += chunk) {
    const end = start + chunk - 1n > end0 ? end0 : start + chunk - 1n;
    ranges.push([start, end]);
  }
  const results: T[][] = new Array(ranges.length);
  let next = 0;
  let done = 0;
  async function worker(): Promise<void> {
    for (;;) {
      const i = next++;
      if (i >= ranges.length) return;
      const [s, e] = ranges[i];
      results[i] = await fetchWithRetry(fetchRange, s, e);
      onProgress?.(++done, ranges.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, ranges.length) }, worker));
  return results.flat();
}
