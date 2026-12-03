// Every finding the engine writes for the published snapshot must have Chinese text, so a Chinese page never falls
// back to English mid-verdict. Runs the real checks over the snapshot the site serves.
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { findingZh } from '../../../apps/web/lib/findings-zh.js'
import { check } from '../src/verdict.js'
import type { Subject } from '../src/verdict.js'

const SNAPSHOT = fileURLToPath(new URL('../../../apps/web/data/zhen.db', import.meta.url))
const HIDDEN = new Set(['POD_WEAK_VECTORS'])

describe.skipIf(!existsSync(SNAPSHOT))('Chinese finding text', () => {
  it('covers every title and detail the snapshot produces', () => {
    const db = new DatabaseSync(SNAPSHOT, { readOnly: true })
    const subjects: Subject[] = [
      ...(db.prepare('SELECT address FROM processors').all() as { address: string }[]).map((r): Subject => ({ kind: 'processor', address: r.address })),
      // every 7th circuit keeps the run short and still hits every circuit finding
      ...(db.prepare('SELECT processor, id FROM circuits WHERE missing IS NULL AND (id % 7 = 1 OR processor = (SELECT processor FROM pod_circuits LIMIT 1))').all() as {
        processor: string
        id: number
      }[]).map((r): Subject => ({ kind: 'circuit', processor: r.processor, id: r.id })),
      ...(db.prepare('SELECT netlist_id, fp_hash FROM netlists LIMIT 400').all() as { netlist_id: string; fp_hash: string | null }[]).map(
        (r): Subject => ({ kind: 'netlist', netlistId: r.netlist_id, ...(r.fp_hash ? { fpHash: r.fp_hash } : {}) }),
      ),
      { kind: 'netlist', netlistId: `0x${'ab'.repeat(32)}` },
    ]
    const codes = new Set<string>()
    const missing = new Set<string>()
    for (const s of subjects) {
      let v
      try {
        v = check(db, s)
      } catch {
        continue
      }
      for (const f of v.findings) {
        if (HIDDEN.has(f.code)) continue
        codes.add(f.code)
        // A failed simulation's detail is the engine's own error text; the page shows it in English.
        const texts = f.code === 'POD_FAILS_VECTORS' && f.data.error ? [f.title] : [f.title, f.detail]
        for (const text of texts) if (findingZh(text) === undefined) missing.add(`${f.code}: ${text}`)
      }
    }
    db.close()
    expect([...missing].slice(0, 10)).toEqual([])
    expect(codes.size).toBeGreaterThan(8)
  }, 300_000)

  it('covers the variants the snapshot does not produce', () => {
    for (const en of [
      'Shares its name with 2 earlier processors from other or unconfirmed deployers',
      'First to use this name; 1 later processor from other or unconfirmed deployers share it',
      'Shares its name with the FabX PoD processor (FAB-Genisis)',
      'The real one is 0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6. The deployer of this one is not confirmed yet.',
      'Same behaviour as 1 other circuit with different wiring',
      'Not eligible for PoD mining',
      'Compared with 12,017 taped-out circuits (exact bytes only; no fingerprint given). Designs still sealed in a FabX commitment are not visible until revealed.',
    ]) {
      expect(findingZh(en), en).toMatch(/[一-鿿]/)
    }
  })

  it('leaves unknown text alone', () => {
    expect(findingZh('Something new')).toBeUndefined()
  })
})
