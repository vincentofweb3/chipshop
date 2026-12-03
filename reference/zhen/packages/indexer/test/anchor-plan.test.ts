import { describe, expect, it } from 'vitest'
import { planAnchor } from '../src/index.js'
import type { AnchorPlanInput } from '../src/index.js'

const ROOT = `0x${'ab'.repeat(32)}`
const ME = '0x00000000000000000000000000000000000000b2'

const input = (over: Partial<AnchorPlanInput> = {}, chain: Partial<AnchorPlanInput['chain']> = {}): AnchorPlanInput => ({
  root: ROOT,
  snapshotBlock: 1000,
  me: ME,
  lowBalanceWei: 10n ** 15n,
  chain: { anchorer: ME, latestBlock: 900, rootAtSnapshot: undefined, headBlock: 1100, balanceWei: 10n ** 16n, ...chain },
  ...over,
})
const skipOf = (i: AnchorPlanInput) => {
  const p = planAnchor(i)
  if (p.action !== 'skip') throw new Error('expected skip')
  return p
}

describe('planAnchor', () => {
  it('anchors a new snapshot from the current anchorer', () => {
    expect(planAnchor(input())).toEqual({ action: 'anchor', warnings: [] })
  })

  it('compares addresses and roots case-insensitively', () => {
    expect(planAnchor(input({ me: ME.toUpperCase().replace('0X', '0x') }, { anchorer: ME })).action).toBe('anchor')
    expect(skipOf(input({}, { rootAtSnapshot: ROOT.toUpperCase().replace('0X', '0x') })).fail).toBe(false)
  })

  it('does nothing, without failing, when this exact root is already anchored', () => {
    const p = skipOf(input({}, { rootAtSnapshot: ROOT }))
    expect(p.fail).toBe(false)
    expect(p.reason).toMatch(/already anchored/)
  })

  it('fails loudly when a different root is already anchored for the block', () => {
    const p = skipOf(input({}, { rootAtSnapshot: `0x${'cd'.repeat(32)}` }))
    expect(p.fail).toBe(true)
    expect(p.reason).toMatch(/different root/)
  })

  it('fails when the wallet is not the anchorer yet (setAnchorer not run)', () => {
    const p = skipOf(input({}, { anchorer: '0x0000000000000000000000000000000000000001' }))
    expect(p.fail).toBe(true)
    expect(p.reason).toMatch(/setAnchorer/)
  })

  it('fails on a block that is not newer than the latest anchor, or is ahead of the chain', () => {
    expect(skipOf(input({ snapshotBlock: 900 })).reason).toMatch(/not newer/)
    expect(skipOf(input({ snapshotBlock: 800 })).fail).toBe(true)
    expect(skipOf(input({ snapshotBlock: 1200 })).reason).toMatch(/ahead of the chain head/)
  })

  it('fails with an empty wallet and warns, but still anchors, with a low one', () => {
    expect(skipOf(input({}, { balanceWei: 0n })).reason).toMatch(/no OKB/)
    const low = planAnchor(input({}, { balanceWei: 10n ** 14n }))
    expect(low.action).toBe('anchor')
    expect(low.warnings.join(' ')).toMatch(/low on OKB/)
  })

  it('rejects a malformed root or block before touching the chain', () => {
    expect(skipOf(input({ root: '0x1234' })).fail).toBe(true)
    expect(skipOf(input({ snapshotBlock: 0 })).fail).toBe(true)
    expect(skipOf(input({ snapshotBlock: 12.5 })).fail).toBe(true)
  })
})
