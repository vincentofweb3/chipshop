import type { DatabaseSync } from 'node:sqlite'
import { keccak_256 } from '@noble/hashes/sha3.js'
import { bytesToHex } from '@zhen/core'
import { decodeAddress, decodeUint } from './abi.js'
import { getMeta, setMeta, transaction } from './db.js'
import type { JsonRpc, RpcCall } from './rpc.js'
import { PROCESSOR_FACTORY, TOPIC_TRANSFER } from './tapeout.js'

/** Block the TapeOut factory was deployed at on X Layer (binary search on eth_getCode). Nothing exists before it. */
export const FACTORY_CREATED_BLOCK = 70_995_047
/** ZhenRegistry deployed at block 76,225,074 on X Layer mainnet. */
export const ZHEN_REGISTRY = '0xba2b0feece41f64ccbf2432c54c425eadb2c9819'
export const REGISTRY_CREATED_BLOCK = 76_225_074

const sigTopic = (sig: string): string => bytesToHex(keccak_256(new TextEncoder().encode(sig)))
export const TOPIC_ATTESTED = sigTopic('Attested(bytes32,address,uint8,uint8,bytes32,uint64)')
export const TOPIC_REVOKED = sigTopic('Revoked(bytes32,string)')
export const SEL_BADGE_OF = sigTopic('badgeOf(bytes32)').slice(0, 10)
const ZERO_ADDR = '0x0000000000000000000000000000000000000000'

/** rpc.xlayer.tech rejects eth_getLogs ranges over 100 blocks. */
const WINDOW = 100

interface RawLog {
  address: string
  topics: string[]
  data: string
  blockNumber: string
  transactionHash: string
  logIndex: string
}

export interface ScanReport {
  from: number
  to: number
  transfers: number
  factoryLogs: number
}

const hex = (n: number): string => `0x${n.toString(16)}`
const topicAddress = (t: string): string => `0x${t.slice(-40)}`.toLowerCase()

/**
 * Read every circuit Transfer (mints included) on the indexed processors and every factory log, from where the last
 * scan stopped (meta 'logs_block') up to `to`. Each RPC client in `rpcs` is one worker taking chunks in parallel.
 * Resumable: meta 'logs_block' only advances to the end of the longest run of finished chunks, so a crash never skips
 * blocks (finished chunks past a gap are re-read, which is harmless: rows are keyed by tx and log index). Run again
 * later to extend it; this is the index's incremental refresh for holders.
 */
export async function scanLogs(
  db: DatabaseSync,
  rpcs: JsonRpc | readonly JsonRpc[],
  o: { to: number; windowsPerBatch?: number; log?: (line: string) => void },
): Promise<ScanReport> {
  const log = o.log ?? (() => undefined)
  const workers = Array.isArray(rpcs) ? (rpcs as readonly JsonRpc[]) : [rpcs as JsonRpc]
  const chunk = WINDOW * (o.windowsPerBatch ?? 5)
  // Forward only: holders are read by `sync` at circuits.indexed_block, so transfers before the earliest of those add
  // nothing. Skip ahead to it; meta 'logs_from' records where the transfer history in this DB starts.
  const ownersRead = (db.prepare('SELECT MIN(indexed_block) AS b FROM circuits').get() as { b: number | null }).b
  const resume = Number(getMeta(db, 'logs_block') ?? FACTORY_CREATED_BLOCK - 1) + 1
  const from = ownersRead != null && ownersRead > resume ? ownersRead : resume
  if (from !== resume) setMeta(db, 'logs_from', String(from))
  const processors = (db.prepare('SELECT address FROM processors').all() as { address: string }[]).map((r) => r.address)
  const putTransfer = db.prepare('INSERT OR IGNORE INTO transfers VALUES (?, ?, ?, ?, ?, ?, ?)')
  const putFactory = db.prepare('INSERT OR IGNORE INTO factory_logs VALUES (?, ?, ?, ?, ?)')
  let transfers = 0
  let factoryLogs = 0
  let lastLogged = from

  const starts: number[] = []
  for (let s = from; s <= o.to; s += chunk) starts.push(s)
  const done = new Map<number, number>() // chunk start -> chunk end, finished but not yet contiguous
  let frontier = from // first block not yet covered by a contiguous finished run
  let next = 0
  let failure: unknown

  async function work(rpc: JsonRpc): Promise<void> {
    while (failure === undefined && next < starts.length) {
      const start = starts[next++]!
      const ranges: [number, number][] = []
      for (let s = start; s <= Math.min(o.to, start + chunk - 1); s += WINDOW) ranges.push([s, Math.min(o.to, s + WINDOW - 1)])
      const calls: RpcCall[] = ranges.flatMap(([a, b]) => [
        { method: 'eth_getLogs', params: [{ fromBlock: hex(a), toBlock: hex(b), address: processors, topics: [TOPIC_TRANSFER] }] },
        { method: 'eth_getLogs', params: [{ fromBlock: hex(a), toBlock: hex(b), address: PROCESSOR_FACTORY }] },
      ])
      const results = await rpc.batch(calls)
      const failed = results.find((r) => !r.ok)
      if (failed && !failed.ok) {
        failure = failed.error
        return
      }
      done.set(start, ranges[ranges.length - 1]![1])
      transaction(db, () => {
        results.forEach((r, i) => {
          for (const l of (r.ok ? r.result : []) as RawLog[]) {
            const block = Number(BigInt(l.blockNumber))
            const logIndex = Number(BigInt(l.logIndex))
            if (i % 2 === 0) {
              if (l.topics.length < 4) continue // ERC-20 style Transfer from another contract; circuits carry the id as topic 3
              putTransfer.run(l.address.toLowerCase(), Number(BigInt(l.topics[3]!)), topicAddress(l.topics[1]!), topicAddress(l.topics[2]!), block, l.transactionHash, logIndex)
              transfers++
            } else {
              putFactory.run(block, l.transactionHash, logIndex, JSON.stringify(l.topics), l.data)
              factoryLogs++
            }
          }
        })
        while (done.has(frontier)) {
          const end = done.get(frontier)!
          done.delete(frontier)
          frontier = end + 1
        }
        if (frontier > from) setMeta(db, 'logs_block', String(frontier - 1))
      })
      if (frontier - lastLogged >= 100_000) {
        log(`logs to block ${frontier - 1} (${Math.round(((frontier - from) / Math.max(1, o.to - from + 1)) * 100)}%): ${transfers} transfers, ${factoryLogs} factory logs`)
        lastLogged = frontier
      }
    }
  }

  await Promise.all(workers.map((rpc) => work(rpc)))
  if (failure !== undefined) throw failure
  log(`logs to block ${frontier - 1} (done): ${transfers} transfers, ${factoryLogs} factory logs`)
  return { from, to: o.to, transfers, factoryLogs }
}

/**
 * Bring circuits.owner up to the latest transfer seen in the log history, so holders stay current between full syncs.
 * Only transfers after the block the owner was read at (circuits.indexed_block) count, so older log rows never
 * overwrite a fresher holder. Returns how many circuits changed holder.
 */
export function applyHolders(db: DatabaseSync): number {
  const latest = `SELECT t.to_addr FROM transfers t WHERE t.processor = circuits.processor AND t.id = circuits.id
         AND t.block > circuits.indexed_block ORDER BY t.block DESC, t.log_index DESC LIMIT 1`
  const res = db
    .prepare(
      `UPDATE circuits SET owner = (${latest})
       WHERE (${latest}) IS NOT NULL AND lower(owner) IS NOT (${latest})`,
    )
    .run()
  return Number(res.changes)
}

/**
 * Read the mints (Transfer from the zero address) of every indexed processor from the factory's deployment up to
 * `to`, so a circuit's minter is known even when it was minted before `logs_from`. Mints go into `transfers` like
 * the rest; applyHolders ignores them because they are older than the owner read. Needs a node that allows wide
 * eth_getLogs ranges (`window`, default 10,000). Resumable from meta 'mints_block'.
 */
export async function scanMints(
  db: DatabaseSync,
  rpc: JsonRpc,
  o: { to: number; window?: number; log?: (line: string) => void },
): Promise<{ from: number; to: number; mints: number }> {
  const log = o.log ?? (() => undefined)
  const window = o.window ?? 10_000
  const from = Number(getMeta(db, 'mints_block') ?? FACTORY_CREATED_BLOCK - 1) + 1
  const processors = (db.prepare('SELECT address FROM processors').all() as { address: string }[]).map((r) => r.address)
  const put = db.prepare('INSERT OR IGNORE INTO transfers VALUES (?, ?, ?, ?, ?, ?, ?)')
  const zeroTopic = `0x${'0'.repeat(64)}`
  let mints = 0
  for (let s = from; s <= o.to; s += window) {
    const e = Math.min(o.to, s + window - 1)
    const logs = await rpc.call<RawLog[]>('eth_getLogs', [{ fromBlock: hex(s), toBlock: hex(e), address: processors, topics: [TOPIC_TRANSFER, zeroTopic] }])
    transaction(db, () => {
      for (const l of logs) {
        if (l.topics.length < 4) continue
        put.run(l.address.toLowerCase(), Number(BigInt(l.topics[3]!)), ZERO_ADDR, topicAddress(l.topics[2]!), Number(BigInt(l.blockNumber)), l.transactionHash, Number(BigInt(l.logIndex)))
        mints++
      }
      setMeta(db, 'mints_block', String(e))
    })
    if ((s - from) % (window * 50) === 0) log(`mints to block ${e}: ${mints}`)
  }
  log(`mints to block ${o.to} (done): ${mints}`)
  return { from, to: o.to, mints }
}

export interface BadgeScanReport {
  from: number
  to: number
  subjects: number
}

/**
 * Scan ZhenRegistry Attested/Revoked logs from `badges_block` (or REGISTRY_CREATED_BLOCK) to `to`, then read
 * `badgeOf(subject)` for each touched subject and upsert into `badges`. Resumable via meta 'badges_block'.
 */
export async function scanBadges(
  db: DatabaseSync,
  rpcs: JsonRpc | readonly JsonRpc[],
  o: { to: number; registry?: string; fromBlock?: number; windowsPerBatch?: number; log?: (line: string) => void },
): Promise<BadgeScanReport> {
  const log = o.log ?? (() => undefined)
  const workers = Array.isArray(rpcs) ? (rpcs as readonly JsonRpc[]) : [rpcs as JsonRpc]
  const registry = (o.registry ?? ZHEN_REGISTRY).toLowerCase()
  const chunk = WINDOW * (o.windowsPerBatch ?? 10)
  const resume = Number(getMeta(db, 'badges_block') ?? (o.fromBlock ?? REGISTRY_CREATED_BLOCK) - 1) + 1
  const from = resume
  const starts: number[] = []
  for (let s = from; s <= o.to; s += chunk) starts.push(s)

  const touched = new Map<string, string>() // subject -> latest tx hash
  const done = new Map<number, number>()
  let frontier = from
  let lastLogged = from
  let next = 0
  let failure: unknown

  async function work(rpc: JsonRpc): Promise<void> {
    while (failure === undefined && next < starts.length) {
      const start = starts[next++]!
      const ranges: [number, number][] = []
      for (let s = start; s <= Math.min(o.to, start + chunk - 1); s += WINDOW) ranges.push([s, Math.min(o.to, s + WINDOW - 1)])
      const calls: RpcCall[] = ranges.map(([a, b]) => ({
        method: 'eth_getLogs',
        params: [{ fromBlock: hex(a), toBlock: hex(b), address: registry, topics: [[TOPIC_ATTESTED, TOPIC_REVOKED]] }],
      }))
      const results = await rpc.batch(calls)
      const failed = results.find((r) => !r.ok)
      if (failed && !failed.ok) {
        failure = failed.error
        return
      }
      done.set(start, ranges[ranges.length - 1]![1])
      for (const r of results) {
        for (const l of (r.ok ? r.result : []) as RawLog[]) {
          const subject = l.topics[1]?.toLowerCase()
          if (subject) touched.set(subject, l.transactionHash.toLowerCase())
        }
      }
      while (done.has(frontier)) {
        const end = done.get(frontier)!
        done.delete(frontier)
        frontier = end + 1
      }
      if (frontier - lastLogged >= 50_000) {
        const pct = Math.round(((frontier - from) / Math.max(1, o.to - from + 1)) * 100)
        log(`badges scan to block ${frontier - 1} (${pct}%): ${touched.size} subjects`)
        lastLogged = frontier
      }
    }
  }

  await Promise.all(workers.map((rpc) => work(rpc)))
  if (failure !== undefined) throw failure

  const subjects = [...touched.keys()]
  const tag = hex(o.to)
  const reader = workers[0]!
  const putBadge = db.prepare(
    `INSERT INTO badges(subject, seller, kind, level, verdict_hash, checked_block, issued_block, revoked, processor, circuit_id, tx)
     VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(subject) DO UPDATE SET seller = excluded.seller, kind = excluded.kind, level = excluded.level,
       verdict_hash = excluded.verdict_hash, checked_block = excluded.checked_block, issued_block = excluded.issued_block,
       revoked = excluded.revoked, processor = excluded.processor, circuit_id = excluded.circuit_id,
       tx = COALESCE(excluded.tx, badges.tx)`,
  )

  const rows: {
    subject: string
    seller: string
    kind: number
    level: number
    verdictHash: string
    checkedBlock: number
    issuedBlock: number
    revoked: number
    processor: string | null
    circuitId: number | null
    tx: string | null
  }[] = []

  for (let i = 0; i < subjects.length; i += 10) {
    const batch = subjects.slice(i, i + 10)
    const res = await reader.batch(
      batch.map((sub) => ({ method: 'eth_call', params: [{ to: registry, data: `${SEL_BADGE_OF}${sub.slice(2)}` }, tag] })),
    )
    batch.forEach((sub, k) => {
      const r = res[k]!
      if (!r.ok) throw r.error
      const ret = r.result as string
      const seller = decodeAddress(ret, 1).toLowerCase()
      if (seller === ZERO_ADDR) return
      const kind = Number(decodeUint(ret, 4))
      const proc = decodeAddress(ret, 7).toLowerCase()
      const cid = Number(decodeUint(ret, 8))
      rows.push({
        subject: sub,
        seller,
        kind,
        level: Number(decodeUint(ret, 5)),
        verdictHash: `0x${ret.slice(2, 66)}`.toLowerCase(),
        checkedBlock: Number(decodeUint(ret, 2)),
        issuedBlock: Number(decodeUint(ret, 3)),
        revoked: Number(decodeUint(ret, 6)) !== 0 ? 1 : 0,
        processor: kind === 1 && proc !== ZERO_ADDR ? proc : null,
        circuitId: kind === 1 && proc !== ZERO_ADDR ? cid : null,
        tx: touched.get(sub) ?? null,
      })
    })
  }

  transaction(db, () => {
    for (const b of rows) {
      putBadge.run(b.subject, b.seller, b.kind, b.level, b.verdictHash, b.checkedBlock, b.issuedBlock, b.revoked, b.processor, b.circuitId, b.tx)
    }
    if (frontier > from) setMeta(db, 'badges_block', String(frontier - 1))
  })
  log(`badges to block ${Math.max(from - 1, frontier - 1)}: ${rows.length} subjects`)
  return { from, to: o.to, subjects: rows.length }
}
