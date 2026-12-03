import { describe, expect, it } from 'vitest'
import { firstTaper, openDb, JsonRpc, RevertError, sync, TapeOutReader } from '../src/index.js'
import { MockChain, txHash } from './mock-chain.js'
import type { MockProcessor } from './mock-chain.js'

const NAND = '0x00000002000003'
const NAND_SWAPPED = '0x00000003000002' // same function, different bytes
const AND = '0x0000000200000300000004000004'
const BAD = '0x07' // unknown opcode
const A = '0x00000000000000000000000000000000000000a1'
const B = '0x00000000000000000000000000000000000000b2'
const C = '0x00000000000000000000000000000000000000c3'
const owner = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`

function fixture(): MockChain {
  const processors: MockProcessor[] = [
    {
      address: A,
      name: 'My4004',
      createdAt: 10,
      circuits: [
        { netlist: NAND, nIn: 2, nOut: 1, gateCount: 1, owner: owner(1), tapedAt: 20 },
        { netlist: NAND, nIn: 2, nOut: 1, gateCount: 1, owner: owner(2), tapedAt: 30 },
        { netlist: AND, nIn: 2, nOut: 1, gateCount: 2, owner: owner(1), tapedAt: 40 },
      ],
    },
    {
      address: B,
      name: 'My 4004',
      createdAt: 50,
      circuits: [
        { netlist: NAND_SWAPPED, nIn: 2, nOut: 1, gateCount: 1, owner: owner(3), tapedAt: 60 },
        { netlist: BAD, nIn: 2, nOut: 1, gateCount: 0, owner: owner(3), tapedAt: 70 },
      ],
    },
  ]
  return new MockChain(100, processors)
}

const rpcFor = (chain: MockChain, maxBatch = 10): JsonRpc =>
  new JsonRpc({ url: 'mock://rpc', fetch: chain.fetch, minIntervalMs: 0, maxBatch, sleep: async () => undefined })

describe('JsonRpc', () => {
  it('splits into node-sized batches and keeps order', async () => {
    const chain = fixture()
    const rpc = rpcFor(chain, 2)
    const res = await rpc.batch(Array.from({ length: 5 }, () => ({ method: 'eth_blockNumber', params: [] })))
    expect(res.every((r) => r.ok && r.result === '0x64')).toBe(true)
    expect(chain.requests).toBe(3)
  })

  it('retries rate-limited requests and reports reverts as final', async () => {
    const chain = fixture()
    chain.failEvery = 2
    const rpc = rpcFor(chain)
    for (let i = 0; i < 5; i++) expect(await rpc.call('eth_blockNumber', [])).toBe('0x64')
    await expect(rpc.call('eth_call', [{ to: A, data: `0x084d60f1${'0'.repeat(63)}9` }, 'latest'])).rejects.toBeInstanceOf(RevertError)
  })
})

describe('sync', () => {
  it('indexes processors, circuits, duplicates, fingerprints and name clones', async () => {
    const chain = fixture()
    chain.failEvery = 7 // sync must survive rate limits
    const db = openDb(':memory:')
    const report = await sync({ db, reader: new TapeOutReader(rpcFor(chain), chain.head), fabx: false })
    expect(report).toMatchObject({ processors: 2, newProcessors: 2, newCircuits: 5, missingCircuits: 0 })

    const groups = db.prepare('SELECT netlist_id, COUNT(*) AS n FROM circuits GROUP BY netlist_id ORDER BY n DESC').all() as { n: number }[]
    expect(groups.map((g) => g.n)).toEqual([2, 1, 1, 1])

    const fp = (hex: string): { fp_kind: string; fp_hash: string | null } =>
      db.prepare('SELECT fp_kind, fp_hash FROM netlists WHERE bytes = ?').get(Uint8Array.from(hex.slice(2).match(/../g)!, (x) => parseInt(x, 16))) as {
        fp_kind: string
        fp_hash: string | null
      }
    expect(fp(NAND).fp_kind).toBe('exhaustive')
    expect(fp(NAND_SWAPPED).fp_hash).toBe(fp(NAND).fp_hash)
    expect(fp(AND).fp_hash).not.toBe(fp(NAND).fp_hash)
    expect(fp(BAD).fp_kind).toBe('ill-formed')

    const names = db.prepare('SELECT name_norm FROM processors ORDER BY idx').all() as { name_norm: string }[]
    expect(names[0]!.name_norm).toBe(names[1]!.name_norm)
  })

  it('is incremental: a second pass reads only new processors and circuits', async () => {
    const chain = fixture()
    const db = openDb(':memory:')
    const rpc = rpcFor(chain)
    await sync({ db, reader: new TapeOutReader(rpc, chain.head), fabx: false })
    expect((await sync({ db, reader: new TapeOutReader(rpc, chain.head), fabx: false })).newCircuits).toBe(0)

    chain.processors[1]!.circuits.push({ netlist: AND, nIn: 2, nOut: 1, gateCount: 2, owner: owner(4), tapedAt: 110 })
    chain.processors.push({ address: C, name: 'Fresh', createdAt: 115, circuits: [] })
    chain.head = 120
    const r = await sync({ db, reader: new TapeOutReader(rpc, chain.head), fabx: false })
    expect(r).toMatchObject({ newProcessors: 1, newCircuits: 1, fingerprinted: 0 }) // AND already fingerprinted
  })

  it('loads FabX tasks and PoD records', async () => {
    const chain = fixture()
    chain.fabx = {
      taskbank: { tasks: [{ id: 2, name: 'GC-002', kind: 'comb', nIn: 2, nOut: 1, cycles: 1, Cref: 81 }] },
      miners: { block: 99, owners: { [owner(1)]: [{ circuits: A, circuitId: 1, taskId: 2, block: 21 }] } },
    }
    const db = openDb(':memory:')
    await sync({ db, reader: new TapeOutReader(rpcFor(chain), chain.head), fetch: chain.fetch })
    expect(db.prepare('SELECT task_id, start_block FROM pod_circuits').all()).toEqual([{ task_id: 2, start_block: 21 }])
  })
})

describe('firstTaper', () => {
  it('finds the tape-out block, tx and original taper, then serves it from cache', async () => {
    const chain = fixture()
    const db = openDb(':memory:')
    const rpc = rpcFor(chain)
    await sync({ db, reader: new TapeOutReader(rpc, chain.head), fabx: false })
    const t = await firstTaper(db, rpc, B, 1, chain.head)
    expect(t).toEqual({ processor: B, id: 1, block: 60, tx: txHash(1, 1), taper: owner(3), timestamp: 1_700_000_060 })
    const before = chain.requests
    expect(await firstTaper(db, rpc, B, 1, chain.head)).toEqual(t)
    expect(chain.requests).toBe(before)
    expect(await firstTaper(db, rpc, B, 9, chain.head)).toBeUndefined()
  })
})
