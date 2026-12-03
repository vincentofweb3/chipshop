import { existsSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { computeSiteStats } from '../src/index.js'

const DB = fileURLToPath(new URL('../../../apps/web/data/zhen.db', import.meta.url))
const JSON_PATH = fileURLToPath(new URL('../../../apps/web/data/stats.json', import.meta.url))

describe('precomputed site stats', () => {
  it.skipIf(!existsSync(DB))('apps/web/data/stats.json matches the snapshot it ships with', () => {
    // The web app serves this file instead of scanning every circuit per request; a stale copy would show wrong numbers.
    // Fix: node scripts/write-site-json.mjs apps/web/data/zhen.db
    expect(existsSync(JSON_PATH)).toBe(true)
    const db = new DatabaseSync(DB, { readOnly: true })
    const fresh = computeSiteStats(db)
    db.close()
    expect(JSON.parse(readFileSync(JSON_PATH, 'utf8'))).toEqual(fresh)
  })
})
