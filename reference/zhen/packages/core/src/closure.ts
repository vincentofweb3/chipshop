// Load a circuit and everything it REFs from an async source (RPC, database, cache),
// then link it. Each (cpu, id) is fetched once per cache.

import { DEFAULT_LINK_LIMITS, IllFormedNetlistError, decodeNetlist, linkCircuit } from './netlist.js'
import type { Circuit, LinkLimits } from './netlist.js'

export interface StoredCircuit {
  readonly netlist: Uint8Array
  readonly nIn: number
  readonly nOut: number
}

/** Returns the stored circuit, or undefined when (cpu, id) is not a circuit of a registered processor. */
export type CircuitSource = (cpu: string, id: bigint) => Promise<StoredCircuit | undefined>

export type CircuitCache = Map<string, Promise<Circuit | undefined>>

const key = (cpu: string, id: bigint): string => `${cpu.toLowerCase()}:${id}`

/**
 * Fetch and link (cpu, id) with its whole REF closure.
 * Returns undefined when the root circuit does not exist; throws IllFormedNetlistError when it is not well-formed.
 */
export function loadCircuit(
  source: CircuitSource,
  cpu: string,
  id: bigint,
  cache: CircuitCache = new Map(),
  limits: LinkLimits = DEFAULT_LINK_LIMITS,
  depth = 0,
): Promise<Circuit | undefined> {
  const k = key(cpu, id)
  const hit = cache.get(k)
  if (hit) return hit
  const pending = (async (): Promise<Circuit | undefined> => {
    if (depth > limits.maxDepth) throw new IllFormedNetlistError(`REF depth exceeds limit ${limits.maxDepth}`)
    const stored = await source(cpu, id)
    if (!stored) return undefined
    const refs = decodeNetlist(stored.netlist, stored.nIn).filter((e) => e.op === 'ref')
    const linked = new Map<string, Circuit | undefined>()
    await Promise.all(
      refs.map(async (r) => {
        linked.set(key(r.cpu, r.id), await loadCircuit(source, r.cpu, r.id, cache, limits, depth + 1))
      }),
    )
    return linkCircuit(stored.netlist, stored.nIn, stored.nOut, (c, i) => linked.get(key(c, i)), limits)
  })()
  cache.set(k, pending)
  // Do not keep a failed load (e.g. a transient RPC error) in the cache.
  pending.catch(() => cache.delete(k))
  return pending
}
