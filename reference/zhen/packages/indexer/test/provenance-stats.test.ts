import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildMerkle, getMeta, JsonRpc, openDb, POD_PROCESSOR, sync, TapeOutReader } from '../src/index.js'
import { shareTenths } from '../../../apps/web/lib/shares.js'
import { MockChain } from './mock-chain.js'

const PROVENANCE_KEYS = [
  'ORIGIN',
  'REFERENCE_DESIGN',
  'DUPLICATE',
  'OWN_REMINT',
  'COMMON_TEMPLATE',
  'TRIVIAL_DESIGN',
] as const

const SNAPSHOT_PATH = fileURLToPath(new URL('../../../apps/web/data/zhen.db', import.meta.url))

describe('shareTenths', () => {
  it('always sums to 100.0% and hands the leftover tenths to the largest remainders', () => {
    expect(shareTenths([1, 1, 1])).toEqual([334, 333, 333])
    expect(shareTenths([2, 1])).toEqual([667, 333])
    expect(shareTenths([5, 0])).toEqual([1000, 0])
    expect(shareTenths([0, 0])).toEqual([0, 0])
    for (const counts of [[7, 13, 29, 1, 0, 3], [12323, 1, 1, 1, 1, 1], [3, 3, 3, 3, 3, 3]]) {
      expect(shareTenths(counts).reduce((a: number, x: number) => a + x, 0)).toBe(1000)
    }
  })
})

describe('provenance categories (merkle_provenance)', () => {
  it('sums the six provenance categories to the indexed circuit count in the committed snapshot', () => {
    const db = new DatabaseSync(SNAPSHOT_PATH, { readOnly: true })
    try {
      const totalCircuits = Number(
        (db.prepare('SELECT COUNT(*) AS n FROM circuits WHERE netlist_id IS NOT NULL AND missing IS NULL').get() as { n: number }).n,
      )
      const raw = getMeta(db, 'merkle_provenance')
      expect(raw).toBeTruthy()
      const counts = JSON.parse(raw!) as Record<string, number>
      for (const k of PROVENANCE_KEYS) {
        expect(typeof counts[k], k).toBe('number')
        expect(counts[k], k).toBeGreaterThanOrEqual(0)
      }
      expect(Object.keys(counts).sort()).toEqual([...PROVENANCE_KEYS].sort())
      const sum = PROVENANCE_KEYS.reduce((acc, k) => acc + (counts[k] ?? 0), 0)
      expect(sum).toBe(totalCircuits)
      // The landing page shows each share to one decimal; largest-remainder rounding keeps the six at 100.0%.
      const tenths = shareTenths(PROVENANCE_KEYS.map((k) => counts[k] ?? 0))
      expect(tenths.reduce((acc: number, x: number) => acc + x, 0)).toBe(1000)
    } finally {
      db.close()
    }
  })

  it('writes all six categories summing to indexed circuits when building a fresh Merkle tree', async () => {
    const owner = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`
    const BIG = '0x0000000200000300000004000004'
    const TINY = '0x00000002000003'
    const c = (netlist: string, gates: number, who: number, at: number) => ({
      netlist,
      nIn: 2,
      nOut: 1,
      gateCount: gates,
      owner: owner(who),
      tapedAt: at,
    })
    const chain = new MockChain(100, [
      {
        address: POD_PROCESSOR,
        name: 'FAB-Genisis',
        createdAt: 5,
        circuits: [
          c(BIG, 6, 1, 10), // ORIGIN
          c(BIG, 6, 1, 11), // OWN_REMINT
          c(BIG, 6, 2, 12), // DUPLICATE
          c(TINY, 1, 3, 13), // ORIGIN (tiny)
          c(TINY, 1, 4, 14), // TRIVIAL_DESIGN
        ],
      },
    ])
    chain.fabx = { taskbank: { tasks: [] }, vectors: {}, miners: { block: 99, owners: {} } }
    const rpc = new JsonRpc({ url: 'mock://rpc', fetch: chain.fetch, minIntervalMs: 0, sleep: async () => undefined })
    const db = openDb(':memory:')
    await sync({ db, reader: new TapeOutReader(rpc, chain.head), fetch: chain.fetch })
    buildMerkle(db)

    const counts = JSON.parse(getMeta(db, 'merkle_provenance')!) as Record<string, number>
    for (const k of Object.keys(counts)) {
      expect(PROVENANCE_KEYS).toContain(k)
    }
    const sum = PROVENANCE_KEYS.reduce((acc, k) => acc + (counts[k] ?? 0), 0)
    expect(sum).toBe(5)
    expect(counts).toEqual({
      ORIGIN: 2,
      DUPLICATE: 1,
      OWN_REMINT: 1,
      TRIVIAL_DESIGN: 1,
    })
  })
})
