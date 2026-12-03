import { readFileSync } from 'node:fs'
import { keccak_256 } from '@noble/hashes/sha3.js'
import { describe, expect, it } from 'vitest'
import {
  beat,
  bytesToHex,
  decodeNetlist,
  designCost,
  encodeNetlist,
  functionalFingerprint,
  hexToBytes,
  linkCircuit,
  netlistId,
  normalizeName,
} from '../src/index.js'
import type { RawElement } from '../src/index.js'

const fixtures = JSON.parse(readFileSync(new URL('./fixtures/tap02-vectors.json', import.meta.url), 'utf8')) as {
  valid: { name: string; nIn: number; nOut: number; netlist: string; truthTable?: { inputs: string; outputs: string }[] }[]
}
const popcount = fixtures.valid.find((f) => f.name === 'popcount8_3151')!
const popBytes = hexToBytes(popcount.netlist)
const popCircuit = linkCircuit(popBytes, popcount.nIn, popcount.nOut)

/** Same function, different bytes: swap the operands of every NAND. */
const rewire = (bytes: Uint8Array, nIn: number): Uint8Array =>
  encodeNetlist(decodeNetlist(bytes, nIn).map((e): RawElement => (e.op === 'nand' ? { ...e, a: e.b, b: e.a } : e)))

describe('netlistId', () => {
  it('equals keccak256(uint32 nIn ++ uint32 nOut ++ netlist)', () => {
    const packed = new Uint8Array([0, 0, 0, 8, 0, 0, 0, 4, ...popBytes])
    expect(netlistId(popBytes, 8, 4)).toBe(bytesToHex(keccak_256(packed)))
  })

  it('changes with pin counts and with any byte', () => {
    expect(netlistId(popBytes, 8, 4)).not.toBe(netlistId(popBytes, 9, 4))
    expect(netlistId(rewire(popBytes, 8), 8, 4)).not.toBe(netlistId(popBytes, 8, 4))
  })
})

describe('functionalFingerprint', () => {
  it('exhaustive table agrees with the scalar evaluator on every row', () => {
    // Recompute the table row by row with the scalar path and compare with the TAP-02 fixture.
    for (const row of popcount.truthTable!) {
      expect(bytesToHex(beat(popCircuit, new Uint8Array(0), hexToBytes(row.inputs)).outputs)).toBe(`0x${row.outputs}`)
    }
    const fp = functionalFingerprint(popCircuit)
    expect(fp.kind).toBe('exhaustive')
    expect(fp.kind === 'exhaustive' && fp.vectors).toBe(256)
  })

  it('matches a rewired copy and differs from a different function', () => {
    const twin = linkCircuit(rewire(popBytes, 8), 8, 4)
    expect(functionalFingerprint(twin)).toEqual(functionalFingerprint(popCircuit))
    const nand = linkCircuit(hexToBytes('0x00000002000003'), 2, 1)
    const and = linkCircuit(hexToBytes('0x0000000200000300000004000004'), 2, 1)
    expect(functionalFingerprint(nand)).not.toEqual(functionalFingerprint(and))
  })

  it('handles fewer than 32 rows (masking unused lanes)', () => {
    const nand = linkCircuit(hexToBytes('0x00000002000003'), 2, 1)
    const fp = functionalFingerprint(nand)
    expect(fp.kind === 'exhaustive' && fp.vectors).toBe(4)
    expect(functionalFingerprint(nand)).toEqual(fp)
  })

  it('samples sequential circuits deterministically', () => {
    const toggle = fixtures.valid.find((f) => f.name === 'toggle')!
    const c = linkCircuit(hexToBytes(toggle.netlist), toggle.nIn, toggle.nOut)
    const a = functionalFingerprint(c)
    expect(a.kind).toBe('sampled')
    expect(functionalFingerprint(c)).toEqual(a)
  })

  it('falls back to sampling above maxExhaustiveInputs and refuses past maxWork', () => {
    expect(functionalFingerprint(popCircuit, { maxExhaustiveInputs: 4 }).kind).toBe('sampled')
    expect(functionalFingerprint(popCircuit, { maxWork: 10 })).toEqual({ kind: 'too-large', gateCount: popCircuit.gateCount })
  })
})

describe('designCost (FabX C = A · max(d,1)^3)', () => {
  it('counts NAND area and depth', () => {
    expect(designCost(linkCircuit(hexToBytes('0x00000002000003'), 2, 1))).toEqual({ nand: 1, latch: 0, area: 1, depth: 1, cost: 1 })
    // AND = NAND then NAND-as-inverter: 2 gates, depth 2 -> C = 2 * 8
    expect(designCost(linkCircuit(hexToBytes('0x0000000200000300000004000004'), 2, 1))?.cost).toBe(16)
  })

  it('weights LATCH area by 6 and ends paths at register inputs', () => {
    const toggle = fixtures.valid.find((f) => f.name === 'toggle')!
    const c = designCost(linkCircuit(hexToBytes(toggle.netlist), toggle.nIn, toggle.nOut))!
    expect(c.latch).toBe(1)
    expect(c.area).toBe(c.nand + 6)
    expect(c.cost).toBe(c.area * Math.max(c.depth, 1) ** 3)
  })

  it('returns undefined for REF circuits (not PoD-eligible)', () => {
    const refCase = JSON.parse(readFileSync(new URL('./fixtures/tap02-vectors.json', import.meta.url), 'utf8')).valid.find(
      (f: { refs: unknown[] }) => f.refs.length > 0,
    )
    const target = refCase.refs[0]
    const sub = linkCircuit(hexToBytes(target.netlist), target.nIn, target.nOut)
    const c = linkCircuit(hexToBytes(refCase.netlist), refCase.nIn, refCase.nOut, () => sub)
    expect(designCost(c)).toBeUndefined()
  })
})

describe('normalizeName', () => {
  it('folds spacing, case, punctuation and width', () => {
    expect(normalizeName('My 4004')).toBe(normalizeName('My4004'))
    expect(normalizeName('MY-4004')).toBe('my4004')
    expect(normalizeName('Ｍｙ４００４')).toBe('my4004')
    expect(normalizeName('My​4004')).toBe('my4004')
  })

  it('keeps distinct names distinct', () => {
    expect(normalizeName('真1049')).not.toBe(normalizeName('1049'))
    expect(normalizeName('TapeAI')).not.toBe(normalizeName('TapeAI Agent'))
  })
})
