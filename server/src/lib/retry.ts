// Transient-RPC-failure retry for one-shot writes (shop sponsor, register),
// on top of viem's own transport-level retry -- that layer retries individual
// JSON-RPC requests, but a multi-step flow (simulate -> write -> wait for
// receipt) has no retry across the whole step if one link flakes. Launch day
// means heavy, shared-RPC congestion (same https://rpc.xlayer.tech every team
// is hitting), so this matters more today than it did in dev.
//
// Only retries errors that look transient (timeouts, rate limits, network
// resets) -- a real revert (e.g. "ERC20: transfer amount exceeds balance")
// is deterministic and must fail fast, not retry into a longer wait for the
// same answer.
const TRANSIENT_PATTERNS = [
  "rate limit",
  "429",
  "timeout",
  "timed out",
  "econnreset",
  "econnrefused",
  "socket hang up",
  "fetch failed",
  "network",
  "nonce too low", // relayer-nonce race under concurrent requests -- a fresh read+retry resolves it
  "replacement transaction underpriced",
];

function isTransient(err: unknown): boolean {
  const msg = String((err as { message?: string } | undefined)?.message ?? err).toLowerCase();
  return TRANSIENT_PATTERNS.some((p) => msg.includes(p));
}

export async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 4): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= maxAttempts || !isTransient(err)) throw err;
      const delay = Math.min(400 * 2 ** (attempt - 1), 5000) + Math.random() * 200;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
