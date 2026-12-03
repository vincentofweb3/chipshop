// One sync pass: processors -> circuits -> fingerprints -> FabX PoD data.
// Every stage is resumable: progress is committed per chunk, so a crash or rate-limit loses at most one chunk.

import type { DatabaseSync } from 'node:sqlite'
import {
  IllFormedNetlistError,
  decodeNetlist,
  designCost,
  firstFailingVector,
  functionalFingerprint,
  hexToBytes,
  linkCircuit,
  loadCircuit,
  netlistId,
  normalizeName,
} from '@zhen/core'
import type { Circuit, CircuitCache, StoredCircuit, TestVector } from '@zhen/core'
import { processorCreator } from './attribution.js'
import { setMeta, transaction } from './db.js'
import type { NetlistRow, ProcessorRow } from './db.js'
import { fetchMinerRecords, fetchTasks, fetchVectors } from './fabx.js'
import { POD_PROCESSOR, XLAYER_CHAIN_ID } from './tapeout.js'
import type { TapeOutReader } from './tapeout.js'

export interface SyncOptions {
  readonly db: DatabaseSync
  readonly reader: TapeOutReader
  readonly log?: (msg: string) => void
  /** Restrict circuit sync to these processor addresses (lowercase). */
  readonly only?: readonly string[]
  /** Circuits per RPC round (3 calls each; keep calls <= rpc maxBatch multiples). */
  readonly circuitsPerChunk?: number
  readonly fabx?: boolean
  readonly fetch?: typeof fetch
}

export interface SyncReport {
  block: number
  processors: number
  newProcessors: number
  newCircuits: number
  missingCircuits: number
  fingerprinted: number
  podRecords: number
}

const PROCESSOR_CHUNK = 50

export async function syncProcessors(db: DatabaseSync, reader: TapeOutReader, log: (m: string) => void): Promise<number> {
  const known = Number((db.prepare('SELECT COUNT(*) AS n FROM processors').get() as { n: number }).n)
  const count = await reader.processorCount()
  for (let start = known; start < count; start += PROCESSOR_CHUNK) {
    const idx = Array.from({ length: Math.min(PROCESSOR_CHUNK, count - start) }, (_, k) => start + k)
    const addrs = (await reader.processorsAt(idx)).map((a) => a.toLowerCase())
    const names = await reader.names(addrs)
    const insert = db.prepare('INSERT OR IGNORE INTO processors(address, idx, name, name_norm) VALUES(?, ?, ?, ?)')
    transaction(db, () => addrs.forEach((a, k) => insert.run(a, idx[k]!, names[k] ?? null, names[k] ? normalizeName(names[k]!) : null)))
    log(`processors ${Math.min(start + PROCESSOR_CHUNK, count)}/${count}`)
  }
  const all = db.prepare('SELECT address FROM processors ORDER BY idx').all() as { address: string }[]
  const update = db.prepare('UPDATE processors SET next_id = ? WHERE address = ?')
  for (let i = 0; i < all.length; i += PROCESSOR_CHUNK) {
    const addrs = all.slice(i, i + PROCESSOR_CHUNK).map((r) => r.address)
    const next = await reader.nextIds(addrs)
    transaction(db, () => addrs.forEach((a, k) => update.run(next[k]!, a)))
  }
  return count - known
}

export async function syncCircuits(
  db: DatabaseSync,
  reader: TapeOutReader,
  log: (m: string) => void,
  only?: readonly string[],
  perChunk = 3,
): Promise<{ added: number; missing: number }> {
  let rows = db.prepare('SELECT * FROM processors WHERE synced_id < next_id - 1 ORDER BY idx').all() as unknown as ProcessorRow[]
  if (only) rows = rows.filter((r) => only.includes(r.address))
  const insNetlist = db.prepare('INSERT OR IGNORE INTO netlists(netlist_id, bytes, n_in, n_out, has_ref) VALUES(?, ?, ?, ?, ?)')
  const insCircuit = db.prepare(
    `INSERT INTO circuits(processor, id, netlist_id, n_state, gate_count, owner, missing, indexed_block)
     VALUES(?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(processor, id) DO UPDATE SET netlist_id = excluded.netlist_id, n_state = excluded.n_state,
       gate_count = excluded.gate_count, owner = excluded.owner, missing = excluded.missing, indexed_block = excluded.indexed_block`,
  )
  const setSynced = db.prepare('UPDATE processors SET synced_id = ? WHERE address = ?')
  let added = 0
  let missing = 0
  const total = rows.reduce((s, r) => s + (r.next_id - 1 - r.synced_id), 0)
  for (const p of rows) {
    for (let from = p.synced_id + 1; from < p.next_id; from += perChunk) {
      const ids = Array.from({ length: Math.min(perChunk, p.next_id - from) }, (_, k) => from + k)
      const reads = await reader.circuits(p.address, ids)
      transaction(db, () => {
        for (const r of reads) {
          if ('missing' in r) {
            insCircuit.run(p.address, r.id, null, null, null, null, r.missing, reader.block)
            missing++
            continue
          }
          const id = netlistId(r.netlist, r.nIn, r.nOut)
          let hasRef = 0
          try {
            hasRef = decodeNetlist(r.netlist, r.nIn).some((e) => e.op === 'ref') ? 1 : 0
          } catch {
            // Stored but undecodable: kept, and flagged when fingerprinted.
          }
          insNetlist.run(id, r.netlist, r.nIn, r.nOut, hasRef)
          insCircuit.run(p.address, r.id, id, r.nState, r.gateCount, r.owner, null, reader.block)
          added++
        }
        setSynced.run(ids.at(-1)!, p.address)
      })
      if (added % 300 < perChunk) log(`circuits ${added + missing}/${total} (${p.name ?? p.address} #${ids.at(-1)})`)
    }
  }
  return { added, missing }
}

/** Source that prefers the local index and falls back to the chain (REF targets not yet indexed). */
function localFirstSource(db: DatabaseSync, reader: TapeOutReader) {
  const q = db.prepare(
    `SELECT n.bytes, n.n_in, n.n_out FROM circuits c JOIN netlists n ON n.netlist_id = c.netlist_id
     WHERE c.processor = ? AND c.id = ?`,
  )
  return async (cpu: string, id: bigint): Promise<StoredCircuit | undefined> => {
    const row = q.get(cpu.toLowerCase(), Number(id)) as { bytes: Uint8Array; n_in: number; n_out: number } | undefined
    return row ? { netlist: row.bytes, nIn: row.n_in, nOut: row.n_out } : reader.source(cpu, id)
  }
}

async function linkStored(row: NetlistRow, source: ReturnType<typeof localFirstSource>, cache: CircuitCache): Promise<Circuit> {
  if (!row.has_ref) return linkCircuit(row.bytes, row.n_in, row.n_out)
  const targets = new Map<string, Circuit | undefined>()
  for (const e of decodeNetlist(row.bytes, row.n_in)) {
    if (e.op === 'ref') targets.set(`${e.cpu}:${e.id}`, await loadCircuit(source, e.cpu, e.id, cache))
  }
  return linkCircuit(row.bytes, row.n_in, row.n_out, (cpu, id) => targets.get(`${cpu}:${id}`))
}

export async function syncFingerprints(db: DatabaseSync, reader: TapeOutReader, log: (m: string) => void): Promise<number> {
  const rows = db.prepare('SELECT * FROM netlists WHERE fp_kind IS NULL').all() as unknown as NetlistRow[]
  const save = db.prepare('UPDATE netlists SET fp_kind = ?, fp_hash = ?, fp_error = ? WHERE netlist_id = ?')
  const source = localFirstSource(db, reader)
  const cache: CircuitCache = new Map()
  let done = 0
  for (const row of rows) {
    try {
      const fp = functionalFingerprint(await linkStored(row, source, cache))
      save.run(fp.kind, fp.kind === 'too-large' ? null : fp.hash, null, row.netlist_id)
    } catch (e) {
      if (!(e instanceof IllFormedNetlistError)) throw e
      save.run('ill-formed', null, e.message, row.netlist_id)
    }
    if (++done % 500 === 0) log(`fingerprints ${done}/${rows.length}`)
  }
  return done
}

/** True when one fixed output word matches every cycle of every vector, i.e. a constant circuit passes. */
function constantPasses(vectors: readonly { expected: Uint8Array }[], nOut: number): boolean {
  const chunk = Math.ceil(nOut / 8)
  const first = vectors[0]?.expected.subarray(0, chunk)
  if (!first || chunk === 0) return false
  return vectors.every((v) => {
    for (let off = 0; off < v.expected.length; off += chunk) {
      for (let i = 0; i < chunk; i++) if (v.expected[off + i] !== first[i]) return false
    }
    return true
  })
}

export async function syncPod(db: DatabaseSync, fetcher: typeof fetch = fetch): Promise<number> {
  const [tasks, miners] = await Promise.all([fetchTasks(XLAYER_CHAIN_ID, fetcher), fetchMinerRecords(XLAYER_CHAIN_ID, fetcher)])
  const vectors = new Map<number, { input: Uint8Array; expected: Uint8Array }[]>()
  for (const t of tasks) {
    const list = await fetchVectors(XLAYER_CHAIN_ID, t.id, fetcher)
    vectors.set(t.id, list.sort((a, b) => a.index - b.index).map((v) => ({ input: hexToBytes(v.input), expected: hexToBytes(v.expectedOut) })))
  }
  const insTask = db.prepare(
    'INSERT INTO pod_tasks(id, name, kind, n_in, n_out, cycles, cref, raw, degenerate) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
  const insVec = db.prepare('INSERT INTO pod_vectors(task_id, idx, input, expected) VALUES(?, ?, ?, ?)')
  const insRec = db.prepare(
    'INSERT OR REPLACE INTO pod_circuits(processor, circuit_id, task_id, start_block, miner) VALUES(?, ?, ?, ?, ?)',
  )
  transaction(db, () => {
    db.exec('DELETE FROM pod_tasks; DELETE FROM pod_circuits; DELETE FROM pod_vectors; DELETE FROM pod_designs;')
    for (const t of tasks) {
      const v = vectors.get(t.id) ?? []
      const degenerate = constantPasses(v, t.nOut) ? 1 : 0
      insTask.run(t.id, t.name, t.kind, t.nIn, t.nOut, t.cycles, t.Cref, JSON.stringify(t), degenerate)
      v.forEach((x, i) => insVec.run(t.id, i, x.input, x.expected))
    }
    for (const r of miners.records) insRec.run(r.processor, r.circuitId, r.taskId, r.block, r.owner)
    setMeta(db, 'pod_block', String(miners.block))
  })
  syncPodDesigns(db)
  return miners.records.filter((r) => r.processor === POD_PROCESSOR).length
}

/** Cost and FabX-vector result for every distinct (netlist, task) mined on the PoD processor. */
export function syncPodDesigns(db: DatabaseSync): number {
  const pairs = db
    .prepare(
      `SELECT DISTINCT c.netlist_id, pc.task_id, n.bytes, n.n_in, n.n_out, n.has_ref, t.cycles
       FROM pod_circuits pc JOIN circuits c ON c.processor = pc.processor AND c.id = pc.circuit_id
       JOIN netlists n ON n.netlist_id = c.netlist_id JOIN pod_tasks t ON t.id = pc.task_id
       WHERE pc.processor = ?`,
    )
    .all(POD_PROCESSOR) as unknown as {
    netlist_id: string
    task_id: number
    bytes: Uint8Array
    n_in: number
    n_out: number
    has_ref: number
    cycles: number
  }[]
  const vecQ = db.prepare('SELECT input, expected FROM pod_vectors WHERE task_id = ? ORDER BY idx')
  const vecCache = new Map<number, TestVector[]>()
  const ins = db.prepare(
    'INSERT OR REPLACE INTO pod_designs(netlist_id, task_id, cost, passes, failed_vector, error) VALUES(?, ?, ?, ?, ?, ?)',
  )
  transaction(db, () => {
    for (const p of pairs) {
      if (!vecCache.has(p.task_id)) vecCache.set(p.task_id, vecQ.all(p.task_id) as unknown as TestVector[])
      try {
        if (p.has_ref) throw new Error('contains REF (not PoD-eligible)')
        const c = linkCircuit(p.bytes, p.n_in, p.n_out)
        const failed = firstFailingVector(c, vecCache.get(p.task_id)!, p.cycles)
        ins.run(p.netlist_id, p.task_id, designCost(c)?.cost ?? null, failed === -1 ? 1 : 0, failed === -1 ? null : failed, null)
      } catch (e) {
        ins.run(p.netlist_id, p.task_id, null, 0, null, e instanceof Error ? e.message : String(e))
      }
    }
  })
  return pairs.length
}

/** Deployer of every processor that shares a name with another one (name findings depend on it). */
export async function syncCreators(db: DatabaseSync, reader: TapeOutReader, log: (m: string) => void): Promise<number> {
  const rows = db
    .prepare(
      `SELECT address FROM processors WHERE creator IS NULL AND name_norm IN
       (SELECT name_norm FROM processors WHERE name_norm IS NOT NULL AND name_norm <> '' GROUP BY name_norm HAVING COUNT(*) > 1)`,
    )
    .all() as { address: string }[]
  for (const [i, r] of rows.entries()) {
    await processorCreator(db, reader.rpc, r.address, reader.block)
    if ((i + 1) % 20 === 0) log(`creators ${i + 1}/${rows.length}`)
  }
  return rows.length
}

export async function sync(o: SyncOptions): Promise<SyncReport> {
  const log = o.log ?? (() => undefined)
  log(`snapshot block ${o.reader.block}`)
  const newProcessors = await syncProcessors(o.db, o.reader, log)
  await syncCreators(o.db, o.reader, log)
  const { added, missing } = await syncCircuits(o.db, o.reader, log, o.only, o.circuitsPerChunk)
  const fingerprinted = await syncFingerprints(o.db, o.reader, log)
  const podRecords = o.fabx === false ? 0 : await syncPod(o.db, o.fetch)
  setMeta(o.db, 'last_sync_block', String(o.reader.block))
  const processors = Number((o.db.prepare('SELECT COUNT(*) AS n FROM processors').get() as { n: number }).n)
  return { block: o.reader.block, processors, newProcessors, newCircuits: added, missingCircuits: missing, fingerprinted, podRecords }
}
