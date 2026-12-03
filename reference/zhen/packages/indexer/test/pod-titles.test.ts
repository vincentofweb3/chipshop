import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { POD_TITLES_EN } from '../../../apps/web/lib/pod-titles.js'

const SNAPSHOT_PATH = fileURLToPath(new URL('../../../apps/web/data/zhen.db', import.meta.url))

describe('English PoD task titles', () => {
  it('covers the tasks in the committed snapshot', () => {
    // A task FabX adds later falls back to the gate and pin summary (podTaskEnTitle), so this must not fail the
    // refresh: it only checks that the map still covers nearly every task in the snapshot.
    const db = new DatabaseSync(SNAPSHOT_PATH, { readOnly: true })
    try {
      const names = db.prepare('SELECT name FROM pod_tasks WHERE degenerate = 0').all() as { name: string | null }[]
      expect(names.length).toBeGreaterThan(0)
      const covered = names.filter((r) => POD_TITLES_EN[(r.name ?? '').split(' ')[0] ?? '']).length
      expect(covered / names.length).toBeGreaterThanOrEqual(0.9)
    } finally {
      db.close()
    }
  })

  it('has only well-formed, non-empty titles', () => {
    for (const [code, title] of Object.entries(POD_TITLES_EN)) {
      expect(code).toMatch(/^GC-\d{3}$/)
      expect(title.trim().length).toBeGreaterThan(0)
    }
  })
})
