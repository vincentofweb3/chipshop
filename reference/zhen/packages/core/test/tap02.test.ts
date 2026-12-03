import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { beat, bytesToHex, decodeNetlist, encodeNetlist, hexToBytes, linkCircuit, loadCircuit } from '../src/index.js'
import type { Circuit, RefResolver, StoredCircuit } from '../src/index.js'

interface FixtureRef { cpu: string; id: number; nIn: number; nOut: number; netlist: string }
interface FixtureCase {
  name: string
  nIn: number
  nOut: number
  nState?: number
  netlist: string
  refs: FixtureRef[]
  reason?: string
  truthTable?: { inputs: string; outputs: string }[]
  beats?: { state: string; inputs: string; newState: string; outputs: string }[]
}
const fixtures = JSON.parse(readFileSync(new URL('./fixtures/tap02-vectors.json', import.meta.url), 'utf8')) as {
  valid: FixtureCase[]
  illFormed: FixtureCase[]
  packingEdgeCases: { cases: { case: string; inputs: string; outputs: string }[] }
}

/** Resolver over the fixture's own REF targets, linking each lazily. */
function resolverFor(refs: FixtureRef[]): RefResolver {
  const linked = new Map<string, Circuit>()
  const resolve: RefResolver = (cpu, id) => {
    const k = `${cpu}:${id}`
    const done = linked.get(k)
    if (done) return done
    const r = refs.find((x) => x.cpu.toLowerCase() === cpu && BigInt(x.id) === id)
    if (!r) return undefined
    const c = linkCircuit(hexToBytes(r.netlist), r.nIn, r.nOut, resolve)
    linked.set(k, c)
    return c
  }
  return resolve
}

const link = (f: FixtureCase): Circuit => linkCircuit(hexToBytes(f.netlist), f.nIn, f.nOut, resolverFor(f.refs))
const empty = new Uint8Array(0)
const strip = (h: string): string => h.replace(/^0x/, '')

describe('TAP-02 valid circuits', () => {
  for (const f of fixtures.valid) {
    it(`${f.name}: decodes, reports nState, matches every vector`, () => {
      const c = link(f)
      expect(c.nState).toBe(f.nState ?? 0)
      for (const row of f.truthTable ?? []) {
        expect(strip(bytesToHex(beat(c, empty, hexToBytes(row.inputs)).outputs))).toBe(row.outputs)
      }
      for (const b of f.beats ?? []) {
        const r = beat(c, hexToBytes(b.state), hexToBytes(b.inputs))
        expect(strip(bytesToHex(r.outputs))).toBe(b.outputs)
        expect(strip(bytesToHex(r.newState))).toBe(b.newState)
      }
    })

    it(`${f.name}: encode(decode(x)) === x`, () => {
      const bytes = hexToBytes(f.netlist)
      expect(bytesToHex(encodeNetlist(decodeNetlist(bytes, f.nIn)))).toBe(bytesToHex(bytes))
    })
  }

  it('has truth tables or beat sequences for every valid case', () => {
    for (const f of fixtures.valid) expect((f.truthTable?.length ?? 0) + (f.beats?.length ?? 0)).toBeGreaterThan(0)
  })
})

describe('TAP-02 ill-formed netlists', () => {
  for (const f of fixtures.illFormed) {
    it(`${f.name}: rejected with "${f.reason}"`, () => {
      expect(() => link(f)).toThrowError(f.reason)
    })
  }
})

describe('TAP-02 §5 lenient input packing', () => {
  const nand = link(fixtures.valid.find((f) => f.name === 'nand')!)
  for (const p of fixtures.packingEdgeCases.cases) {
    it(p.case, () => {
      expect(strip(bytesToHex(beat(nand, empty, hexToBytes(p.inputs)).outputs))).toBe(p.outputs)
    })
  }
})

describe('limits', () => {
  it('rejects REF chains deeper than the limit', () => {
    const f = fixtures.valid.find((x) => x.refs.length > 0)!
    expect(() => linkCircuit(hexToBytes(f.netlist), f.nIn, f.nOut, resolverFor(f.refs), { maxGates: 1e6, maxDepth: 0 })).toThrowError(
      'REF depth exceeds limit 0',
    )
  })

  it('rejects circuits above the gate budget', () => {
    const f = fixtures.valid.find((x) => x.name === 'popcount8_3151')!
    expect(() => linkCircuit(hexToBytes(f.netlist), f.nIn, f.nOut, undefined, { maxGates: 3, maxDepth: 4 })).toThrowError(
      'gate count exceeds limit 3',
    )
  })
})

describe('loadCircuit (async REF closure)', () => {
  it('links the same circuit as the sync resolver and fetches each target once', async () => {
    const f = fixtures.valid.find((x) => x.refs.length > 0)!
    const root = '0x00000000000000000000000000000000000000ff'
    const fetched: string[] = []
    const source = async (cpu: string, id: bigint): Promise<StoredCircuit | undefined> => {
      fetched.push(`${cpu}:${id}`)
      if (cpu === root && id === 1n) return { netlist: hexToBytes(f.netlist), nIn: f.nIn, nOut: f.nOut }
      const r = f.refs.find((x) => x.cpu.toLowerCase() === cpu && BigInt(x.id) === id)
      return r ? { netlist: hexToBytes(r.netlist), nIn: r.nIn, nOut: r.nOut } : undefined
    }
    const c = await loadCircuit(source, root, 1n)
    expect(c?.nState).toBe(f.nState)
    expect(new Set(fetched).size).toBe(fetched.length)
    expect(await loadCircuit(source, root, 2n)).toBeUndefined()
  })

  it('does not cache a failed fetch', async () => {
    let calls = 0
    const flaky = async (): Promise<StoredCircuit | undefined> => {
      calls += 1
      if (calls === 1) throw new Error('rpc down')
      return { netlist: hexToBytes('0x00000002000003'), nIn: 2, nOut: 1 }
    }
    const cache = new Map()
    await expect(loadCircuit(flaky, '0x00000000000000000000000000000000000000ff', 1n, cache)).rejects.toThrow('rpc down')
    expect((await loadCircuit(flaky, '0x00000000000000000000000000000000000000ff', 1n, cache))?.nIn).toBe(2)
  })
})
