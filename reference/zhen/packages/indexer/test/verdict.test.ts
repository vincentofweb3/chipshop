import { describe, expect, it } from 'vitest'
import { functionalFingerprint, hexToBytes, linkCircuit, netlistId } from '@zhen/core'
import { check, checkLive, JsonRpc, NotIndexedError, openDb, POD_PROCESSOR, sync, TapeOutReader } from '../src/index.js'
import type { Verdict } from '../src/index.js'
import { MockChain } from './mock-chain.js'

const AND = '0x0000000200000300000004000004' // 2 gates, depth 2: C = 16
const AND_REWIRED = '0x0000000300000200000004000004' // same function and cost, different bytes
const AND_SLOW = '0x00000002000003000000040000040000000500000500000006000006' // 4 gates, depth 4: C = 256
const NAND = '0x00000002000003'
const IMPOSTOR = '0x00000000000000000000000000000000000000ee'
const OTHER = '0x00000000000000000000000000000000000000dd'
const REDEPLOY = '0x00000000000000000000000000000000000000de'
const owner = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`
const codes = (v: Verdict): string[] => v.findings.map((f) => f.code)

const ZERO = '0x00000001000001' // constant 0: passes vectors that only ever expect 0

async function indexed() {
  const c = (netlist: string, gates: number, who: number, at: number) => ({ netlist, nIn: 2, nOut: 1, gateCount: gates, owner: owner(who), tapedAt: at })
  const chain = new MockChain(100, [
    {
      address: POD_PROCESSOR,
      name: 'FAB-Genisis',
      createdAt: 5,
      circuits: [c(AND, 6, 1, 10), c(AND, 6, 2, 11), c(AND_SLOW, 8, 3, 12), c(AND_REWIRED, 6, 4, 13), c(NAND, 5, 6, 14), c(ZERO, 5, 7, 15)],
    },
    { address: IMPOSTOR, name: 'FAB Genisis', createdAt: 20, circuits: [], creator: owner(66) },
    { address: OTHER, name: 'Gates', createdAt: 30, circuits: [c(NAND, 5, 5, 40)] },
    { address: REDEPLOY, name: 'Gates', createdAt: 35, circuits: [] }, // same default deployer as OTHER
  ])
  const and = ['00', '01', '02', '03'].map((input, index) => ({ index, input: `0x${input}`, expectedOut: input === '03' ? '0x01' : '0x00' }))
  const allZero = ['00', '01', '02', '03'].map((input, index) => ({ index, input: `0x${input}`, expectedOut: '0x00' }))
  const task = (id: number, name: string) => ({ id, name, kind: 'comb', nIn: 2, nOut: 1, cycles: 1, Cref: 500 })
  chain.fabx = {
    taskbank: { tasks: [task(3, 'GC-003 AND'), task(9, 'GC-009 broken')] },
    vectors: { 3: and, 9: allZero },
    miners: {
      block: 99,
      owners: Object.fromEntries(
        [1, 2, 3, 4, 6, 7].map((id) => [
          owner(id),
          [{ circuits: POD_PROCESSOR, circuitId: id === 6 ? 5 : id === 7 ? 6 : id, taskId: id === 7 ? 9 : 3, block: 10 + id }],
        ]),
      ),
    },
  }
  const rpc = new JsonRpc({ url: 'mock://rpc', fetch: chain.fetch, minIntervalMs: 0, sleep: async () => undefined })
  const db = openDb(':memory:')
  await sync({ db, reader: new TapeOutReader(rpc, chain.head), fetch: chain.fetch })
  return db
}

const fpOf = (hex: string): string => {
  const fp = functionalFingerprint(linkCircuit(hexToBytes(hex), 2, 1))
  if (fp.kind === 'too-large') throw new Error('unexpected')
  return fp.hash
}

describe('circuit verdicts on the PoD processor', () => {
  it('first, lowest-cost design: origin, leader, official processor', async () => {
    const v = check(await indexed(), { kind: 'circuit', processor: POD_PROCESSOR, id: 1 })
    expect(codes(v)).toEqual(['ORIGIN', 'POD_LEADER', 'OFFICIAL_PROCESSOR'])
    expect(v.level).toBe('clear')
    expect(v.checkedAtBlock).toBe(100)
  })

  it('duplicate of an earlier circuit is caution with origin pointer', async () => {
    const v = check(await indexed(), { kind: 'circuit', processor: POD_PROCESSOR, id: 2 })
    expect(codes(v)[0]).toBe('DUPLICATE')
    expect(v.findings[0]!.data.originId).toBe(1)
    expect(v.level).toBe('caution')
  })

  it('higher-cost design is ranked against the task', async () => {
    const v = check(await indexed(), { kind: 'circuit', processor: POD_PROCESSOR, id: 3 })
    const pod = v.findings.find((f) => f.code === 'POD_NOT_BEST')!
    expect(pod.data).toMatchObject({ cost: 256, bestCost: 16, rank: 2, designs: 3 })
  })

  it('a design that fails the task vectors is danger and excluded from ranking', async () => {
    const db = await indexed()
    const v = check(db, { kind: 'circuit', processor: POD_PROCESSOR, id: 5 }) // NAND mined as AND
    expect(v.findings.find((f) => f.code === 'POD_FAILS_VECTORS')?.data.failedVector).toBe(0)
    const slow = check(db, { kind: 'circuit', processor: POD_PROCESSOR, id: 3 }).findings.find((f) => f.code === 'POD_NOT_BEST')!
    expect(slow.data.bestCost).toBe(16) // NAND (C = 1) does not count: it fails
  })

  it('flags tasks whose vectors expect a constant output', async () => {
    const db = await indexed()
    const v = check(db, { kind: 'circuit', processor: POD_PROCESSOR, id: 6 })
    expect(codes(v)).toContain('POD_WEAK_VECTORS')
    expect(db.prepare('SELECT id, degenerate FROM pod_tasks ORDER BY id').all()).toEqual([
      { id: 3, degenerate: 0 },
      { id: 9, degenerate: 1 },
    ])
  })

  it('equal cost started later loses the tie, shown as mining risk without moving the provenance level', async () => {
    const v = check(await indexed(), { kind: 'circuit', processor: POD_PROCESSOR, id: 4 })
    const tie = v.findings.find((f) => f.code === 'POD_TIE_LOST')!
    expect(tie.severity).toBe('info')
    expect(v.level).toBe('clear')
  })
})

describe('processor verdicts', () => {
  it('flags a processor from another deployer that reuses the PoD processor name', async () => {
    const v = check(await indexed(), { kind: 'processor', address: IMPOSTOR })
    expect(codes(v)).toEqual(['IMPERSONATES_KNOWN', 'NO_CIRCUITS'])
    expect(v.findings[0]!.severity).toBe('danger')
    expect(v.findings[0]!.data.official).toBe(POD_PROCESSOR)
  })

  it('treats same-name processors from the same deployer as redeploys, not look-alikes', async () => {
    const v = check(await indexed(), { kind: 'processor', address: REDEPLOY })
    expect(codes(v)).toEqual(['SAME_DEPLOYER', 'NO_CIRCUITS'])
    expect(v.level).toBe('clear')
  })
})

describe('netlist verdicts (hashes only)', () => {
  it('an already taped-out non-template netlist is caution', async () => {
    const v = check(await indexed(), { kind: 'netlist', netlistId: netlistId(hexToBytes(NAND), 2, 1) })
    expect(codes(v)).toEqual(['ALREADY_TAPED_OUT'])
    expect(v.level).toBe('caution')
  })

  it('a new netlist solving a PoD task is ranked by its claimed cost', async () => {
    const fresh = '0x0000000300000200000004000004000000050000050000000600000600000007000007000000080000080000' // not indexed
    const v = check(await indexed(), { kind: 'netlist', netlistId: netlistId(hexToBytes(fresh), 2, 1), fpHash: fpOf(AND), cost: 16 })
    expect(codes(v)).toEqual(['SAME_FUNCTION', 'POD_TIE_LOST'])
    expect(v.findings[1]!.data.claimed).toBe(true)
  })

  it('a rewired copy of a non-PoD circuit shows as same function', async () => {
    const v = check(await indexed(), { kind: 'netlist', netlistId: netlistId(hexToBytes('0x00000003000002'), 2, 1), fpHash: fpOf(NAND) })
    expect(codes(v)).toEqual(['SAME_FUNCTION'])
    expect(v.findings[0]!.data.proof).toBe('truth-table')
  })

  it('an unknown netlist is clear', async () => {
    const v = check(await indexed(), { kind: 'netlist', netlistId: `0x${'ab'.repeat(32)}` })
    expect(v.level).toBe('clear')
    expect(codes(v)).toEqual(['NO_MATCH'])
  })
})

describe('verdictHash', () => {
  it('is stable for the same verdict and changes with the subject', async () => {
    const db = await indexed()
    const a = check(db, { kind: 'circuit', processor: POD_PROCESSOR, id: 1 })
    expect(check(db, { kind: 'circuit', processor: POD_PROCESSOR, id: 1 }).verdictHash).toBe(a.verdictHash)
    expect(check(db, { kind: 'circuit', processor: POD_PROCESSOR, id: 2 }).verdictHash).not.toBe(a.verdictHash)
    expect(a.verdictHash).toMatch(/^0x[0-9a-f]{64}$/)
  })
})

describe('live fallback (checkLive)', () => {
  it('verifies post-sync circuits, newly deployed processors, rewired clones, and rejects EOAs', async () => {
    const db = await indexed()
    const NEW_PROC = '0x00000000000000000000000000000000000000ff'
    const EOA = '0x0000000000000000000000000000000000000099'
    const OR_BRAND_NEW = '0x000000020000020000000300000300000004000005'
    const c = (netlist: string, gates: number, who: number, at: number) => ({ netlist, nIn: 2, nOut: 1, gateCount: gates, owner: owner(who), tapedAt: at })
    const chain = new MockChain(150, [
      {
        address: POD_PROCESSOR,
        name: 'FAB-Genisis',
        createdAt: 5,
        circuits: [
          c(AND, 6, 1, 10),
          c(AND, 6, 2, 11),
          c(AND_SLOW, 8, 3, 12),
          c(AND_REWIRED, 6, 4, 13),
          c(NAND, 5, 6, 14),
          c(ZERO, 5, 7, 15),
          c(AND, 6, 8, 120), // id #7: post-sync exact copy on same processor
          c(OR_BRAND_NEW, 3, 9, 125), // id #8: post-sync brand-new netlist
        ],
      },
      { address: IMPOSTOR, name: 'FAB Genisis', createdAt: 20, circuits: [], creator: owner(66) },
      { address: OTHER, name: 'Gates', createdAt: 30, circuits: [c(NAND, 5, 5, 40)] },
      { address: REDEPLOY, name: 'Gates', createdAt: 35, circuits: [] },
      {
        address: NEW_PROC,
        name: 'FAB-Genisis',
        createdAt: 130,
        circuits: [
          c(NAND, 5, 10, 131), // id #1: copy of indexed NAND on another processor
          c('0x00000003000002', 5, 11, 132), // id #2: rewired NAND (same function, different bytes)
        ],
      },
    ])
    const rpc = new JsonRpc({ url: 'mock://rpc', fetch: chain.fetch, minIntervalMs: 0, sleep: async () => undefined })
    const reader = new TapeOutReader(rpc, chain.head)

    // 1. Indexed circuit stays fast/offline (live: false)
    const cached = await checkLive(db, reader, { kind: 'circuit', processor: POD_PROCESSOR, id: 1 })
    expect(cached.live).toBe(false)
    expect(cached.verdict.checkedAtBlock).toBe(100)

    // 2. Post-sync duplicate on same processor -> DUPLICATE at block 150
    const liveCopy = await checkLive(db, reader, { kind: 'circuit', processor: POD_PROCESSOR, id: 7 })
    expect(liveCopy.live).toBe(true)
    expect(liveCopy.verdict.checkedAtBlock).toBe(150)
    expect(codes(liveCopy.verdict)).toContain('DUPLICATE')
    expect(liveCopy.verdict.level).toBe('caution')

    // 3. Post-sync brand-new circuit -> ORIGIN
    const liveNew = await checkLive(db, reader, { kind: 'circuit', processor: POD_PROCESSOR, id: 8 })
    expect(liveNew.live).toBe(true)
    expect(codes(liveNew.verdict)).toEqual(['ORIGIN', 'OFFICIAL_PROCESSOR'])
    expect(liveNew.verdict.level).toBe('clear')

    // 4. Post-sync newly deployed processor reusing FAB-Genisis -> IMPERSONATES_KNOWN
    const liveProc = await checkLive(db, reader, { kind: 'processor', address: NEW_PROC })
    expect(liveProc.live).toBe(true)
    expect(codes(liveProc.verdict)).toEqual(['IMPERSONATES_KNOWN'])
    expect(liveProc.processor?.circuits).toBe(2)

    // 5. Post-sync circuit on new processor duplicating indexed NAND -> DUPLICATE
    const liveCrossCopy = await checkLive(db, reader, { kind: 'circuit', processor: NEW_PROC, id: 1 })
    expect(liveCrossCopy.live).toBe(true)
    expect(codes(liveCrossCopy.verdict)).toContain('DUPLICATE')
    expect(liveCrossCopy.verdict.level).toBe('caution')

    // 6. Post-sync rewired clone on new processor -> SAME_FUNCTION
    const liveTwin = await checkLive(db, reader, { kind: 'circuit', processor: NEW_PROC, id: 2 })
    expect(liveTwin.live).toBe(true)
    expect(codes(liveTwin.verdict)).toContain('SAME_FUNCTION')

    // 7. Non-processor EOA throws NotIndexedError
    await expect(checkLive(db, reader, { kind: 'processor', address: EOA })).rejects.toThrow(NotIndexedError)
  })
})


describe('fair provenance: reference matches, own re-mints and tiny designs', () => {
  const BIG = '0x0000000200000300000004000004' // declared as a 6-gate design below
  const TINY = '0x00000002000003' // declared as a 1-gate design
  const LATER = '0x00000000000000000000000000000000000000f1'

  async function fair() {
    const c = (netlist: string, gates: number, who: number, at: number) => ({ netlist, nIn: 2, nOut: 1, gateCount: gates, owner: owner(who), tapedAt: at })
    const chain = new MockChain(100, [
      {
        address: OTHER,
        name: 'Gates',
        createdAt: 30,
        circuits: [
          c(BIG, 6, 1, 40), // #1 origin, wallet 1
          c(BIG, 6, 1, 41), // #2 wallet 1 re-mints its own design
          c(BIG, 6, 2, 42), // #3 wallet 2 copies wallet 1
          c(TINY, 1, 1, 43), // #4 tiny, wallet 1
          c(TINY, 1, 2, 44), // #5 same tiny bytes, wallet 2
        ],
      },
      { address: LATER, name: 'Other', createdAt: 31, circuits: [] },
    ])
    chain.fabx = { taskbank: { tasks: [] }, vectors: {}, miners: { block: 99, owners: {} } }
    const rpc = new JsonRpc({ url: 'mock://rpc', fetch: chain.fetch, minIntervalMs: 0, sleep: async () => undefined })
    const db = openDb(':memory:')
    await sync({ db, reader: new TapeOutReader(rpc, chain.head), fetch: chain.fetch })
    return db
  }
  const prov = (db: Awaited<ReturnType<typeof fair>>, id: number) => check(db, { kind: 'circuit', processor: OTHER, id }).findings[0]!

  it('a wallet re-minting its own design is not called a copier', async () => {
    const f = prov(await fair(), 2)
    expect(f.code).toBe('OWN_REMINT')
    expect(f.severity).toBe('info')
  })

  it('a different wallet taking the same bytes later is still a DUPLICATE', async () => {
    const f = prov(await fair(), 3)
    expect(f.code).toBe('DUPLICATE')
    expect(f.severity).toBe('caution')
    expect(f.data.originId).toBe(1)
  })

  it('own re-mint follows the minter, so selling the first circuit does not change it', async () => {
    const db = await fair()
    const zero = '0x0000000000000000000000000000000000000000'
    const mint = db.prepare('INSERT INTO transfers VALUES (?, ?, ?, ?, ?, ?, ?)')
    mint.run(OTHER, 1, zero, owner(1), 40, '0xa1', 0)
    mint.run(OTHER, 2, zero, owner(1), 41, '0xa2', 0)
    mint.run(OTHER, 3, zero, owner(2), 42, '0xa3', 0)
    // Wallet 1 sells the first circuit to wallet 3: the holder changes, the minter does not.
    db.prepare('UPDATE circuits SET owner = ? WHERE processor = ? AND id = 1').run(owner(3), OTHER)
    expect(prov(db, 2).code).toBe('OWN_REMINT')
    expect(prov(db, 3).code).toBe('DUPLICATE')
  })

  it('a design of four gates or fewer is too simple to show copying', async () => {
    const db = await fair()
    expect(prov(db, 4).code).toBe('ORIGIN')
    const f = prov(db, 5)
    expect(f.code).toBe('TRIVIAL_DESIGN')
    expect(f.severity).toBe('info')
    expect(check(db, { kind: 'circuit', processor: OTHER, id: 5 }).level).toBe('clear')
  })
})

describe('names, deployers and same-function order', () => {
  const SUFFIX = '0x00000000000000000000000000000000000000a1'
  const SIBLING = '0x00000000000000000000000000000000000000a2'
  const PLAIN = '0x00000000000000000000000000000000000000a3'

  async function names() {
    const c = (netlist: string, gates: number, who: number, at: number) => ({ netlist, nIn: 2, nOut: 1, gateCount: gates, owner: owner(who), tapedAt: at })
    const chain = new MockChain(100, [
      { address: POD_PROCESSOR, name: 'FAB-Genisis', createdAt: 5, circuits: [], creator: owner(1) },
      { address: SUFFIX, name: 'FAB-Genisis 矿机', createdAt: 20, circuits: [], creator: owner(77) },
      { address: SIBLING, name: 'Totally Different', createdAt: 25, circuits: [], creator: owner(77) },
      { address: PLAIN, name: 'Plain Name', createdAt: 30, circuits: [c(AND, 6, 5, 40), c(AND_REWIRED, 6, 6, 41)], creator: owner(88) },
    ])
    chain.fabx = { taskbank: { tasks: [] }, vectors: {}, miners: { block: 99, owners: {} } }
    const rpc = new JsonRpc({ url: 'mock://rpc', fetch: chain.fetch, minIntervalMs: 0, sleep: async () => undefined })
    const db = openDb(':memory:')
    await sync({ db, reader: new TapeOutReader(rpc, chain.head), fetch: chain.fetch })
    // sync reads deployers only for colliding names; the real index fills the rest with the creators step.
    const setCreator = db.prepare('UPDATE processors SET creator = ? WHERE address = ?')
    for (const [address, who] of [[POD_PROCESSOR, 1], [SUFFIX, 77], [SIBLING, 77], [PLAIN, 88]] as const) setCreator.run(owner(who), address)
    return db
  }
  const proc = (db: Awaited<ReturnType<typeof names>>, address: string) => check(db, { kind: 'processor', address })

  it('a suffix on a known name does not get past: the name is compared with the deployer', async () => {
    const v = proc(await names(), SUFFIX)
    expect(codes(v)).toEqual(['NAME_CONTAINS_KNOWN', 'NO_CIRCUITS'])
    expect(v.level).toBe('caution')
  })

  it('a deployer that already reused a known name never reads clean on its other processors', async () => {
    const v = proc(await names(), SIBLING)
    expect(codes(v)).toContain('NAME_DEPLOYER_LOOKALIKES')
    expect(v.level).toBe('caution')
  })

  it('reports both NAME_CONTAINS_KNOWN and NAME_DEPLOYER_LOOKALIKES when one deployer has a suffixed known name and an exact known name', async () => {
    const EXACT_IMPOSTOR = '0x00000000000000000000000000000000000000a4'
    const SUFFIX_IMPOSTOR = '0x00000000000000000000000000000000000000a5'
    const chain = new MockChain(100, [
      { address: POD_PROCESSOR, name: 'FAB-Genisis', createdAt: 5, circuits: [], creator: owner(1) },
      { address: EXACT_IMPOSTOR, name: 'FAB-Genisis', createdAt: 20, circuits: [], creator: owner(91) },
      { address: SUFFIX_IMPOSTOR, name: 'FAB-Genisis 矿机', createdAt: 25, circuits: [], creator: owner(91) },
    ])
    chain.fabx = { taskbank: { tasks: [] }, vectors: {}, miners: { block: 99, owners: {} } }
    const rpc = new JsonRpc({ url: 'mock://rpc', fetch: chain.fetch, minIntervalMs: 0, sleep: async () => undefined })
    const db = openDb(':memory:')
    await sync({ db, reader: new TapeOutReader(rpc, chain.head), fetch: chain.fetch })
    const setCreator = db.prepare('UPDATE processors SET creator = ? WHERE address = ?')
    for (const [address, who] of [[POD_PROCESSOR, 1], [EXACT_IMPOSTOR, 91], [SUFFIX_IMPOSTOR, 91]] as const) {
      setCreator.run(owner(who), address)
    }

    const suffixed = check(db, { kind: 'processor', address: SUFFIX_IMPOSTOR })
    expect(codes(suffixed)).toEqual(['NAME_CONTAINS_KNOWN', 'NAME_DEPLOYER_LOOKALIKES', 'NO_CIRCUITS'])
    expect(suffixed.level).toBe('caution')

    // Exact-match path stays unchanged.
    const exact = check(db, { kind: 'processor', address: EXACT_IMPOSTOR })
    expect(codes(exact)).toEqual(['IMPERSONATES_KNOWN', 'NO_CIRCUITS'])
    expect(exact.level).toBe('danger')
  })

  it('a processor with no name concern says why it reads clear', async () => {
    const v = proc(await names(), PLAIN)
    expect(codes(v)).toEqual(['NAME_CLEAR'])
    expect(v.level).toBe('clear')
    expect(v.findings[0]!.detail).toMatch(/^No other processor shares this name/)
  })

  it('the known processor keeps its own verdict', async () => {
    expect(codes(proc(await names(), POD_PROCESSOR))).toContain('OFFICIAL_PROCESSOR')
  })

  it('same-function matches respect who came first: the earliest design is calm, later ones get caution', async () => {
    const db = await names()
    const first = check(db, { kind: 'circuit', processor: PLAIN, id: 1 }).findings.find((f) => f.code === 'SAME_FUNCTION')
    const later = check(db, { kind: 'circuit', processor: PLAIN, id: 2 }).findings.find((f) => f.code === 'SAME_FUNCTION')
    expect(first?.severity).toBe('info')
    expect(later?.severity).toBe('caution')
  })
})
