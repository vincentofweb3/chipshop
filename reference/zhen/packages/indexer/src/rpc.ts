// JSON-RPC client tuned for rpc.xlayer.tech: batches capped at 10 calls, requests spaced out,
// transient errors retried with backoff, reverts reported as final.

export class RpcError extends Error {
  override readonly name: string = 'RpcError'
  constructor(
    message: string,
    readonly code?: number,
  ) {
    super(message)
  }
}

/** The call executed and reverted (e.g. "no circuit"). Retrying will not help. */
export class RevertError extends RpcError {
  override readonly name = 'RevertError'
}

export interface RpcCall {
  readonly method: string
  readonly params: readonly unknown[]
}

export type RpcResult = { readonly ok: true; readonly result: unknown } | { readonly ok: false; readonly error: RpcError }

export interface RpcOptions {
  readonly url: string
  /** Largest batch the node accepts. rpc.xlayer.tech rejects 20, accepts 10. */
  readonly maxBatch?: number
  /** Minimum gap between HTTP requests, to stay under the node's rate limit. */
  readonly minIntervalMs?: number
  readonly maxRetries?: number
  readonly fetch?: typeof fetch
  readonly sleep?: (ms: number) => Promise<void>
}

interface WireResponse {
  id?: number
  result?: unknown
  error?: { code?: number; message?: string }
}

const TRANSIENT = /rate|limit|too many requests|busy|timeout|temporarily|overload|header not found|unavailable/i
const REVERT = /revert/i

function classify(error: { code?: number; message?: string }): RpcError {
  const message = error.message ?? 'unknown rpc error'
  if (error.code === 3 || REVERT.test(message)) return new RevertError(message, error.code)
  return new RpcError(message, error.code)
}

const isTransient = (e: RpcError): boolean => !(e instanceof RevertError) && TRANSIENT.test(e.message)

export class JsonRpc {
  private readonly url: string
  private readonly maxBatch: number
  private readonly minIntervalMs: number
  private readonly maxRetries: number
  private readonly doFetch: typeof fetch
  private readonly sleep: (ms: number) => Promise<void>
  private gate: Promise<void> = Promise.resolve()
  private nextId = 1

  constructor(o: RpcOptions) {
    this.url = o.url
    this.maxBatch = o.maxBatch ?? 10
    this.minIntervalMs = o.minIntervalMs ?? 100
    this.maxRetries = o.maxRetries ?? 6
    this.doFetch = o.fetch ?? fetch
    this.sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
  }

  /** Serialize HTTP requests and keep minIntervalMs between them. */
  private async post(body: unknown): Promise<unknown> {
    const turn = this.gate.then(() => this.sleep(this.minIntervalMs))
    this.gate = turn.catch(() => undefined)
    await turn
    const res = await this.doFetch(this.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) throw new RpcError(`HTTP ${res.status}`, res.status)
    return res.json()
  }

  /** One request for up to maxBatch calls; retries the whole chunk on transport or batch-level failure. */
  private async chunk(calls: readonly RpcCall[]): Promise<RpcResult[]> {
    let pending = calls.map((c, i) => ({ index: i, call: c }))
    const results: RpcResult[] = new Array(calls.length)
    let lastError: RpcError = new RpcError('no attempt made')
    for (let attempt = 0; attempt <= this.maxRetries && pending.length > 0; attempt++) {
      if (attempt > 0) await this.sleep(Math.min(8000, 400 * 2 ** (attempt - 1)))
      const ids = pending.map(() => this.nextId++)
      let reply: unknown
      try {
        reply = await this.post(pending.map((p, k) => ({ jsonrpc: '2.0', id: ids[k], method: p.call.method, params: p.call.params })))
      } catch (e) {
        lastError = e instanceof RpcError ? e : new RpcError(String(e))
        continue
      }
      if (!Array.isArray(reply)) {
        lastError = classify((reply as WireResponse).error ?? { message: 'malformed batch response' })
        if (!isTransient(lastError) && !/batch/i.test(lastError.message)) break
        continue
      }
      const byId = new Map((reply as WireResponse[]).map((r) => [r.id, r]))
      const retry: typeof pending = []
      pending.forEach((p, k) => {
        const r = byId.get(ids[k])
        if (r && 'result' in r && !r.error) results[p.index] = { ok: true, result: r.result }
        else {
          const err = classify(r?.error ?? { message: 'missing response' })
          if (isTransient(err) || !r) {
            lastError = err
            retry.push(p)
          } else results[p.index] = { ok: false, error: err }
        }
      })
      pending = retry
    }
    for (const p of pending) results[p.index] = { ok: false, error: lastError }
    return results
  }

  /** Run any number of calls, split into node-sized batches. Results keep input order. */
  async batch(calls: readonly RpcCall[]): Promise<RpcResult[]> {
    const out: RpcResult[] = []
    for (let i = 0; i < calls.length; i += this.maxBatch) out.push(...(await this.chunk(calls.slice(i, i + this.maxBatch))))
    return out
  }

  /** Single call; throws RevertError or RpcError. */
  async call<T = unknown>(method: string, params: readonly unknown[]): Promise<T> {
    const [r] = await this.batch([{ method, params }])
    if (!r!.ok) throw r!.error
    return r!.result as T
  }
}
