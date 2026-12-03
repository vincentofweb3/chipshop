// Real X Layer circuit proofs against the committed snapshot so any developer or judge can verify Zhen's verdicts.
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { POD_PROCESSOR, check } from '../src/index.js'

const SNAPSHOT = fileURLToPath(new URL('../../../apps/web/data/zhen.db', import.meta.url))

describe.skipIf(!existsSync(SNAPSHOT))('real X Layer snapshot provenance proofs', () => {
  it('traces true optimized PoD duplicate 1056.2.323 (GC-100) back to origin #363 with holder concentration', () => {
    const db = new DatabaseSync(SNAPSHOT, { readOnly: true })
    const v = check(db, { kind: 'circuit', processor: POD_PROCESSOR, id: 1056 })
    const dup = v.findings.find((f) => f.code === 'DUPLICATE')
    expect(dup).toBeDefined()
    expect(dup!.data.originId).toBe(363)
    expect(dup!.data.top2WalletSharePct).toBe(26)
    expect(v.level).toBe('caution')
    db.close()
  })

  it('classifies reference-cost circuit 1961.2.323 (C = Cref = 2,500) as clear REFERENCE_DESIGN with 84% top-2 concentration', () => {
    const db = new DatabaseSync(SNAPSHOT, { readOnly: true })
    const v = check(db, { kind: 'circuit', processor: POD_PROCESSOR, id: 1961 })
    const ref = v.findings.find((f) => f.code === 'REFERENCE_DESIGN')
    expect(ref).toBeDefined()
    expect(ref!.data.originId).toBe(1648)
    expect(ref!.data.top2WalletSharePct).toBe(84)
    expect(v.findings.some((f) => f.code === 'POD_REFERENCE_COST')).toBe(true)
    expect(v.level).toBe('clear')
    db.close()
  })

  it('certifies 80.2.323 (FAB-Genisis #80) as origin and PoD leader for task 13', () => {
    const db = new DatabaseSync(SNAPSHOT, { readOnly: true })
    const v = check(db, { kind: 'circuit', processor: POD_PROCESSOR, id: 80 })
    expect(v.findings.some((f) => f.code === 'ORIGIN')).toBe(true)
    const leader = v.findings.find((f) => f.code === 'POD_LEADER')
    expect(leader).toBeDefined()
    expect(leader!.data.taskId).toBe(13)
    expect(v.level).toBe('clear')
    db.close()
  })

  it('classifies shared starter circuit 48.2.265 (TAPELIQUID #48) calmly as COMMON_TEMPLATE', () => {
    const db = new DatabaseSync(SNAPSHOT, { readOnly: true })
    const proc = db.prepare('SELECT address FROM processors WHERE idx = 265').get() as { address: string }
    const v = check(db, { kind: 'circuit', processor: proc.address, id: 48 })
    const tpl = v.findings.find((f) => f.code === 'COMMON_TEMPLATE')
    expect(tpl).toBeDefined()
    expect(Number(tpl!.data.totalWallets)).toBeGreaterThanOrEqual(75)
    expect(v.level).toBe('clear')
    db.close()
  })

  it('flags impersonator processor 0x00586a4c37039acbfc6ac135cadd49367abf390a as danger', () => {
    const db = new DatabaseSync(SNAPSHOT, { readOnly: true })
    const v = check(db, { kind: 'processor', address: '0x00586a4c37039acbfc6ac135cadd49367abf390a' })
    expect(v.findings.some((f) => f.code === 'IMPERSONATES_KNOWN')).toBe(true)
    expect(v.level).toBe('danger')
    db.close()
  })

  it('drops all C == Cref PoD circuits out of caution and reserves danger strictly for IMPERSONATES_KNOWN', () => {
    const db = new DatabaseSync(SNAPSHOT, { readOnly: true })
    const crefSample = db
      .prepare(
        `SELECT pc.circuit_id AS id FROM pod_circuits pc
         JOIN pod_designs d ON d.netlist_id = (SELECT netlist_id FROM circuits WHERE processor = pc.processor AND id = pc.circuit_id) AND d.task_id = pc.task_id
         JOIN pod_tasks t ON t.id = pc.task_id
         WHERE pc.processor = ? AND d.passes = 1 AND t.cref IS NOT NULL AND d.cost = t.cref AND pc.circuit_id % 25 = 1`,
      )
      .all(POD_PROCESSOR) as { id: number }[]
    for (const r of crefSample) {
      const v = check(db, { kind: 'circuit', processor: POD_PROCESSOR, id: r.id })
      expect(v.level).toBe('clear')
    }
    const procs = db.prepare('SELECT address FROM processors').all() as { address: string }[]
    for (const p of procs) {
      const v = check(db, { kind: 'processor', address: p.address })
      if (v.level === 'danger') {
        expect(v.findings.some((f) => f.code === 'IMPERSONATES_KNOWN')).toBe(true)
      }
    }
    const sample = db.prepare('SELECT processor, id FROM circuits WHERE missing IS NULL AND id % 50 = 1').all() as {
      processor: string
      id: number
    }[]
    for (const c of sample) {
      const v = check(db, { kind: 'circuit', processor: c.processor, id: c.id })
      if (v.level === 'danger') {
        expect(v.findings.some((f) => f.code === 'IMPERSONATES_KNOWN')).toBe(true)
      }
    }
    db.close()
  }, 60_000)
})
