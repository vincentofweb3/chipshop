import { describe, expect, it } from 'vitest'
import {
  buildLevels,
  canonicalJson,
  leafHash,
  pairHash,
  proofAt,
  publicVerdictHash,
  rootOf,
  subjectId,
  toAnchorVerdict,
  verifyProof,
  verifyVerdict,
} from '../src/index.js'
import type { AnchorVerdict } from '../src/index.js'

const PROC = '0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6'

const verdict = (over: Partial<AnchorVerdict> = {}): AnchorVerdict => ({
  subject: { kind: 'circuit', processor: PROC, id: 1648 },
  level: 'clear',
  checkedAtBlock: 76_928_093,
  findings: [{ code: 'ORIGIN', severity: 'info', data: { originId: 1648, wallets: 1 } }],
  ...over,
})

describe('subjectId', () => {
  it('matches ZhenRegistry.circuitSubject (keccak256(abi.encode(1, processor, id)), computed with viem)', () => {
    expect(subjectId({ kind: 'circuit', processor: PROC, id: 1648 })).toBe(
      '0x075a57342c31a180cee92ac9c3af9a5a0ee4623238b435d7f3c6281faae50cf3',
    )
  })
  it('left-pads a processor address like the registry does', () => {
    expect(subjectId({ kind: 'processor', address: PROC })).toBe(`0x000000000000000000000000${PROC.slice(2)}`)
  })
  it('rejects a malformed address', () => {
    expect(() => subjectId({ kind: 'processor', address: '0x1234' })).toThrow()
  })
})

describe('publicVerdictHash', () => {
  it('ignores key order, and v2 tracks every signed field including title and detail', () => {
    const base = publicVerdictHash(verdict())
    const reordered = { findings: verdict().findings, checkedAtBlock: 76_928_093, level: 'clear', subject: verdict().subject }
    expect(publicVerdictHash(reordered as AnchorVerdict)).toBe(base)
    const withText = verdict({ findings: [{ code: 'ORIGIN', severity: 'info', data: { wallets: 1, originId: 1648 }, title: 'x', detail: 'y' } as never] })
    expect(publicVerdictHash(withText)).not.toBe(base)
    const retitled = verdict({ findings: [{ code: 'ORIGIN', severity: 'info', data: { wallets: 1, originId: 1648 }, title: 'x', detail: 'z' } as never] })
    expect(publicVerdictHash(retitled)).not.toBe(publicVerdictHash(withText))
    // v1 proofs from earlier snapshots keep verifying: that scheme never covered display text.
    expect(publicVerdictHash(withText, 'zhen-merkle-v1')).toBe(publicVerdictHash(verdict(), 'zhen-merkle-v1'))
    expect(publicVerdictHash(verdict({ level: 'caution' }))).not.toBe(base)
    expect(publicVerdictHash(verdict({ checkedAtBlock: 1 }))).not.toBe(base)
    expect(publicVerdictHash(verdict({ findings: [] }))).not.toBe(base)
  })
  it('canonicalJson sorts keys and drops undefined', () => {
    expect(canonicalJson({ b: 1, a: [2, { d: undefined, c: 3 }] })).toBe('{"a":[2,{"c":3}],"b":1}')
  })
})

describe('merkle tree', () => {
  const leaves = Array.from({ length: 13 }, (_, i) => leafHash(subjectId({ kind: 'circuit', processor: PROC, id: i }), publicVerdictHash(verdict())))
  const sorted = [...leaves].sort()
  const levels = buildLevels(sorted)
  const root = rootOf(levels)

  it('proves every leaf, including the odd one carried up a level', () => {
    for (let i = 0; i < sorted.length; i++) expect(verifyProof(sorted[i]!, proofAt(levels, i), root)).toBe(true)
  })
  it('handles one and two leaves', () => {
    const one = buildLevels([sorted[0]!])
    expect(rootOf(one)).toBe(sorted[0])
    expect(verifyProof(sorted[0]!, proofAt(one, 0), rootOf(one))).toBe(true)
    const two = buildLevels(sorted.slice(0, 2))
    expect(verifyProof(sorted[1]!, proofAt(two, 1), rootOf(two))).toBe(true)
  })
  it('refuses an empty tree', () => {
    expect(() => buildLevels([])).toThrow()
  })
  it('fails a tampered proof, a wrong leaf and a wrong root', () => {
    const proof = proofAt(levels, 4)
    const bad = [...proof]
    bad[0] = `0x${'00'.repeat(32)}`
    expect(verifyProof(sorted[4]!, bad, root)).toBe(false)
    expect(verifyProof(sorted[4]!, proof.slice(1), root)).toBe(false)
    expect(verifyProof(sorted[5]!, proof, root)).toBe(false)
    expect(verifyProof(sorted[4]!, proof, `0x${'11'.repeat(32)}`)).toBe(false)
  })
  it('separates leaf and node hashing, so an inner node can never be passed off as a verdict leaf', () => {
    const a = subjectId({ kind: 'circuit', processor: PROC, id: 1 })
    const b = publicVerdictHash(verdict())
    expect(leafHash(a, b)).not.toBe(pairHash(a, b))
  })
})

describe('verifyVerdict', () => {
  const v = verdict()
  const others = Array.from({ length: 6 }, (_, i) => leafHash(subjectId({ kind: 'circuit', processor: PROC, id: 100 + i }), `0x${String(i).padStart(64, '0')}`))
  const mine = leafHash(subjectId(v.subject as never), publicVerdictHash(v))
  const sorted = [...others, mine].sort()
  const levels = buildLevels(sorted)
  const root = rootOf(levels)
  const proof = proofAt(levels, sorted.indexOf(mine))

  it('accepts the verdict it was built from', () => {
    expect(verifyVerdict(v, { proof, root }).ok).toBe(true)
  })
  it('rejects a verdict that was changed after anchoring', () => {
    expect(verifyVerdict(verdict({ level: 'danger' }), { proof, root }).ok).toBe(false)
    expect(verifyVerdict(verdict({ findings: [{ code: 'DUPLICATE', severity: 'caution', data: {} }] }), { proof, root }).ok).toBe(false)
  })
  it('rejects a proof for a different subject', () => {
    const other = verdict({ subject: { kind: 'circuit', processor: PROC, id: 1649 } })
    expect(verifyVerdict(other, { proof, root }).ok).toBe(false)
  })
  it('toAnchorVerdict keeps each finding title and detail, so a v2 proof verifies in the browser', () => {
    const full = verdict({
      findings: [
        { code: 'ORIGIN', severity: 'info', title: 'Origin', detail: 'First public tape-out', data: { originId: 1648, wallets: 1 } },
        { code: 'DUPLICATE', severity: 'caution', title: 'Same bytes', detail: 'Taped out earlier', data: { of: 363 } },
      ] as never,
    })
    const leaf = leafHash(subjectId(full.subject as never), publicVerdictHash(full))
    const rest = Array.from({ length: 5 }, (_, i) => leafHash(subjectId({ kind: 'circuit', processor: PROC, id: 200 + i }), `0x${String(i).padStart(64, '0')}`))
    const all = [...rest, leaf].sort()
    const lv = buildLevels(all)
    const p = { proof: proofAt(lv, all.indexOf(leaf)), root: rootOf(lv), scheme: 'zhen-merkle-v2' }
    const sent = toAnchorVerdict(full)
    expect(sent.findings.map((f) => [f.title, f.detail])).toEqual([['Origin', 'First public tape-out'], ['Same bytes', 'Taped out earlier']])
    expect(verifyVerdict(sent, p).ok).toBe(true)
    // The bug this guards: dropping title and detail on the way to the verifier makes every v2 proof fail.
    const stripped = { ...full, findings: full.findings.map((f) => ({ code: f.code, severity: f.severity, data: f.data })) }
    expect(verifyVerdict(stripped, p).ok).toBe(false)
  })
  it('does not verify a netlist verdict', () => {
    expect(verifyVerdict(verdict({ subject: { kind: 'netlist' } }), { proof, root }).ok).toBe(false)
  })
})
