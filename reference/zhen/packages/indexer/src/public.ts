import type { Level, Verdict } from './verdict.js'

/** Findings that are not yet disclosed stay out of every public view and API answer. */
export const HIDDEN_CODES: ReadonlySet<string> = new Set(['POD_WEAK_VECTORS'])

const RANK = { info: 0, caution: 1, danger: 2 } as const

/**
 * The verdict as the public sees it: hidden findings removed and the level taken from what is left, so a page never
 * says "Worth a closer look" without a visible reason. verdictHash still covers the full engine verdict (what a badge
 * signs), so it is the same hash the badge API returns. The Merkle anchor never uses that hash: it hashes this public form.
 */
export function publicVerdict(v: Verdict): Verdict {
  const findings = v.findings.filter((f) => !HIDDEN_CODES.has(f.code))
  if (findings.length === v.findings.length) return v
  const worst = Math.max(0, ...findings.map((f) => RANK[f.severity]))
  const level: Level = worst === 2 ? 'danger' : worst === 1 ? 'caution' : 'clear'
  return { ...v, findings, level }
}
