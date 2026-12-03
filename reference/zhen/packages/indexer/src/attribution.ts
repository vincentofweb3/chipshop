// Who taped out a circuit first, and when. Lazy and cached: about 25 RPC calls per circuit.
// Method: binary-search the first block where nextId() > id (historical eth_call), then read that
// block's logs for the processor's TapedOut event and the ERC-721 mint Transfer.

import type { DatabaseSync } from 'node:sqlite'
import { decodeUint } from './abi.js'
import type { JsonRpc } from './rpc.js'
import { SEL, TOPIC_TAPED_OUT, TOPIC_TRANSFER } from './tapeout.js'

export interface Taper {
  readonly processor: string
  readonly id: number
  readonly block: number
  readonly tx: string
  readonly taper: string
  readonly timestamp: number
}

interface Log {
  topics: string[]
  transactionHash: string
}

const hexBlock = (b: number): string => `0x${b.toString(16)}`
const topicNum = (t: string | undefined): number => (t ? Number(BigInt(t)) : -1)

async function codeExists(rpc: JsonRpc, address: string, block: number): Promise<boolean> {
  return (await rpc.call<string>('eth_getCode', [address, hexBlock(block)])).length > 2
}

/** First block at which the processor contract exists (cached on the processor row). */
export async function processorCreatedBlock(db: DatabaseSync, rpc: JsonRpc, processor: string, head: number): Promise<number> {
  const row = db.prepare('SELECT created_block FROM processors WHERE address = ?').get(processor) as
    | { created_block: number | null }
    | undefined
  if (row?.created_block != null) return row.created_block
  let lo = 0
  let hi = head
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2)
    if (await codeExists(rpc, processor, mid)) hi = mid
    else lo = mid
  }
  db.prepare('UPDATE processors SET created_block = ? WHERE address = ?').run(hi, processor)
  return hi
}

/** Wallet that deployed the processor (sender of the factory transaction that created it), cached on the row. */
export async function processorCreator(db: DatabaseSync, rpc: JsonRpc, processor: string, head: number): Promise<string | undefined> {
  const p = processor.toLowerCase()
  const row = db.prepare('SELECT creator FROM processors WHERE address = ?').get(p) as { creator: string | null } | undefined
  if (row?.creator) return row.creator
  const block = await processorCreatedBlock(db, rpc, p, head)
  const logs = await rpc.call<(Log & { address: string; data?: string })[]>('eth_getLogs', [{ fromBlock: hexBlock(block), toBlock: hexBlock(block) }])
  const needle = p.slice(2)
  const log = logs.find((l) => l.address.toLowerCase() === p || l.topics.some((t) => t.toLowerCase().endsWith(needle)) || (l.data ?? '').toLowerCase().includes(needle))
  if (!log) return undefined
  const tx = await rpc.call<{ from: string } | null>('eth_getTransactionByHash', [log.transactionHash])
  if (!tx) return undefined
  const creator = tx.from.toLowerCase()
  db.prepare('UPDATE processors SET creator = ? WHERE address = ?').run(creator, p)
  return creator
}

/** One past the last circuit id at `block` (nextId() returns the last id minted; see TapeOutReader.nextIds). */
async function nextIdAt(rpc: JsonRpc, processor: string, block: number): Promise<number> {
  try {
    return Number(decodeUint(await rpc.call<string>('eth_call', [{ to: processor, data: SEL.nextId }, hexBlock(block)]))) + 1
  } catch {
    return 1 // not initialized yet at this block: no circuits
  }
}

/** Find (and cache) the original taper of circuit `id`. Returns undefined if it does not exist at `head`. */
export async function firstTaper(db: DatabaseSync, rpc: JsonRpc, processor: string, id: number, head: number): Promise<Taper | undefined> {
  const p = processor.toLowerCase()
  const cached = db.prepare('SELECT * FROM tapers WHERE processor = ? AND id = ?').get(p, id) as Taper | undefined
  if (cached) return { ...cached }
  if ((await nextIdAt(rpc, p, head)) <= id) return undefined

  let lo = (await processorCreatedBlock(db, rpc, p, head)) - 1
  let hi = head
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2)
    if ((await nextIdAt(rpc, p, mid)) > id) hi = mid
    else lo = mid
  }
  const logs = await rpc.call<Log[]>('eth_getLogs', [{ address: p, fromBlock: hexBlock(hi), toBlock: hexBlock(hi) }])
  const taped = logs.find((l) => l.topics[0] === TOPIC_TAPED_OUT && topicNum(l.topics[1]) === id)
  const mint = logs.find(
    (l) => l.topics[0] === TOPIC_TRANSFER && topicNum(l.topics[1]) === 0 && topicNum(l.topics[3]) === id,
  )
  if (!taped || !mint) throw new Error(`no tape-out logs for ${p}#${id} at block ${hi}`)
  const block = await rpc.call<{ timestamp: string }>('eth_getBlockByNumber', [hexBlock(hi), false])
  const taper: Taper = {
    processor: p,
    id,
    block: hi,
    tx: taped.transactionHash,
    taper: `0x${mint.topics[2]!.slice(26)}`,
    timestamp: Number(BigInt(block.timestamp)),
  }
  db.prepare('INSERT OR REPLACE INTO tapers(processor, id, block, tx, taper, timestamp) VALUES(?, ?, ?, ?, ?, ?)').run(
    taper.processor,
    taper.id,
    taper.block,
    taper.tx,
    taper.taper,
    taper.timestamp,
  )
  return taper
}
