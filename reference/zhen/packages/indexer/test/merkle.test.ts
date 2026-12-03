import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildLevels, leafHash, proofAt, publicVerdictHash, rootOf, subjectId, verifyProof, verifyVerdict } from '@zhen/core'
import { buildMerkle, check, getMeta, HIDDEN_CODES, JsonRpc, openDb, POD_PROCESSOR, publicVerdict, readMerkleLeaves, sync, TapeOutReader } from '../src/index.js'
import type { Verdict } from '../src/index.js'
import { MockChain } from './mock-chain.js'

const AND = '0x0000000200000300000004000004'
const NAND = '0x00000002000003'
const ZERO = '0x00000001000001' // constant 0: passes vectors that only ever expect 0, so task 9 reports weak vectors
const owner = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`
const WEAK_CIRCUIT = 6

async function indexed() {
  const c = (netlist: string, gates: number, who: number, at: number) => ({ netlist, nIn: 2, nOut: 1, gateCount: gates, owner: owner(who), tapedAt: at })
  const chain = new MockChain(100, [
    { address: POD_PROCESSOR, name: 'FAB-Genisis', createdAt: 5, circuits: [c(AND, 2, 1, 10), c(AND, 2, 2, 11), c(NAND, 1, 3, 12), c(NAND, 1, 4, 13), c(NAND, 1, 6, 14), c(ZERO, 1, 7, 15)] },
    { address: '0x00000000000000000000000000000000000000ee', name: 'FAB Genisis', createdAt: 20, circuits: [], creator: owner(66) },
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
        [1, 2, 3, 4, 6, 7].map((id) => [owner(id), [{ circuits: POD_PROCESSOR, circuitId: id === 6 ? 5 : id === 7 ? 6 : id, taskId: id === 7 ? 9 : 3, block: 10 + id }]]),
      ),
    },
  }
  const rpc = new JsonRpc({ url: 'mock://rpc', fetch: chain.fetch, minIntervalMs: 0, sleep: async () => undefined })
  const db = openDb(':memory:')
  await sync({ db, reader: new TapeOutReader(rpc, chain.head), fetch: chain.fetch })
  return db
}

const circuit = (id: number) => ({ kind: 'circuit', processor: POD_PROCESSOR, id }) as const
const codes = (v: Verdict): string[] => v.findings.map((f) => f.code)

describe('buildMerkle', () => {
  it('stores one leaf per circuit and processor, a root, and is deterministic', async () => {
    const db = await indexed()
    const circuits = (db.prepare('SELECT COUNT(*) AS n FROM circuits WHERE netlist_id IS NOT NULL').get() as { n: number }).n
    const processors = (db.prepare('SELECT COUNT(*) AS n FROM processors').get() as { n: number }).n
    const a = buildMerkle(db)
    expect(a.leaves).toBe(circuits + processors)
    expect(getMeta(db, 'merkle_root')).toBe(a.root)
    expect(Number(getMeta(db, 'merkle_block'))).toBe(Number(getMeta(db, 'last_sync_block')))
    expect(buildMerkle(db).root).toBe(a.root)
  })

  it('gives every stored leaf a proof that verifies, and the proof fails once tampered', async () => {
    const db = await indexed()
    const { root } = buildMerkle(db)
    const stored = readMerkleLeaves(db)!
    const levels = buildLevels(stored.rows.map((r) => r.leaf))
    expect(rootOf(levels)).toBe(root)
    stored.rows.forEach((r, i) => expect(verifyProof(r.leaf, proofAt(levels, i), root)).toBe(true))

    const v = publicVerdict(check(db, circuit(1)))
    const i = stored.rows.findIndex((r) => r.subject_id === subjectId(circuit(1)))
    const proof = proofAt(levels, i)
    expect(verifyVerdict(v, { proof, root }).ok).toBe(true)
    expect(verifyVerdict({ ...v, level: v.level === 'clear' ? 'danger' : 'clear' }, { proof, root }).ok).toBe(false)
    expect(verifyVerdict(v, { proof: proof.map((h, k) => (k === 0 ? `0x${'ab'.repeat(32)}` : h)), root }).ok).toBe(false)
  })

  it('returns undefined for a snapshot without a tree', async () => {
    expect(readMerkleLeaves(await indexed())).toBeUndefined()
  })
})

describe('hidden findings never reach the anchor', () => {
  it('builds the weak-vectors fixture precisely as the public sees it', async () => {
    const db = await indexed()
    const full = check(db, circuit(WEAK_CIRCUIT))
    expect(codes(full)).toContain('POD_WEAK_VECTORS') // precondition: the engine does flag this circuit
    const pub = publicVerdict(full)
    expect(codes(pub)).not.toContain('POD_WEAK_VECTORS')
    for (const code of HIDDEN_CODES) expect(codes(pub)).not.toContain(code)

    buildMerkle(db)
    const stored = readMerkleLeaves(db)!.rows.find((r) => r.subject_id === subjectId(circuit(WEAK_CIRCUIT)))!
    // The leaf is the public verdict's hash, so a verifier holding only the public API answer can recompute it...
    expect(stored.leaf).toBe(leafHash(subjectId(circuit(WEAK_CIRCUIT)), publicVerdictHash(pub)))
    // ...and it is NOT the leaf of the full engine verdict, so the hidden finding cannot be inferred from or checked against it.
    expect(stored.leaf).not.toBe(leafHash(subjectId(circuit(WEAK_CIRCUIT)), publicVerdictHash(full)))
  })

  it('does not change a leaf when only the hidden finding changes', async () => {
    const db = await indexed()
    const full = check(db, circuit(WEAK_CIRCUIT))
    const altered: Verdict = {
      ...full,
      findings: full.findings.map((f) => (HIDDEN_CODES.has(f.code) ? { ...f, severity: 'danger' as const, data: { anything: 1 } } : f)),
    }
    expect(altered.findings.some((f) => f.severity === 'danger')).toBe(true)
    expect(publicVerdictHash(publicVerdict(altered))).toBe(publicVerdictHash(publicVerdict(full)))
  })

  it('stores nothing but hashes: no finding code or hidden text in the snapshot tables', async () => {
    const db = await indexed()
    buildMerkle(db)
    const rows = db.prepare('SELECT subject_id, leaf FROM merkle_leaves').all() as { subject_id: string; leaf: string }[]
    const meta = db.prepare("SELECT key, value FROM meta WHERE key LIKE 'merkle_%'").all() as { key: string; value: string }[]
    const text = JSON.stringify([rows, meta])
    expect(text).not.toMatch(/WEAK|GC-098|POD_/i)
    for (const r of rows) {
      expect(r.subject_id).toMatch(/^0x[0-9a-f]{64}$/)
      expect(r.leaf).toMatch(/^0x[0-9a-f]{64}$/)
    }
  })
})

describe('published verify script', () => {
  it('the copy served at /verify.mjs is the script in the repo', () => {
    const a = readFileSync(new URL('../../../scripts/verify.mjs', import.meta.url))
    const b = readFileSync(new URL('../../../apps/web/public/verify.mjs', import.meta.url))
    expect(b.equals(a)).toBe(true)
  })
})
