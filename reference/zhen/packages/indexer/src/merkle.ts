import type { DatabaseSync } from 'node:sqlite'
import { ANCHOR_SCHEME, buildLevels, leafHash, publicVerdictHash, rootOf, subjectId } from '@zhen/core'
import { getMeta, setMeta, transaction } from './db.js'
import { publicVerdict } from './public.js'
import { check, NotIndexedError } from './verdict.js'
import type { Subject } from './verdict.js'

export interface MerkleBuild {
  readonly root: string
  readonly snapshotBlock: number
  readonly leaves: number
}

interface LeafRow {
  readonly subject_id: string
  readonly leaf: string
}

/**
 * Build the Merkle tree over the public verdict of every indexed circuit and processor, and store the leaves in the
 * snapshot (`merkle_leaves`) with the root in `meta`. The web app rebuilds the tree from the leaves on first use, so
 * the snapshot carries only 32-byte hashes, never a verdict or a finding code.
 */
export function buildMerkle(db: DatabaseSync, log: (m: string) => void = () => {}): MerkleBuild {
  const snapshotBlock = Number(getMeta(db, 'last_sync_block') ?? 0)
  if (!snapshotBlock) throw new Error('index has no last_sync_block; sync before building the Merkle tree')

  const leaves = new Map<string, string>()
  // How many circuits carry each provenance verdict, counted from the same public verdicts the tree hashes.
  const provenance: Record<string, number> = {}
  const add = (subject: Extract<Subject, { kind: 'circuit' | 'processor' }>): void => {
    try {
      const v = publicVerdict(check(db, subject))
      leaves.set(subjectId(subject), leafHash(subjectId(subject), publicVerdictHash(v)))
      if (subject.kind === 'circuit' && v.findings[0]) provenance[v.findings[0].code] = (provenance[v.findings[0].code] ?? 0) + 1
    } catch (e) {
      if (!(e instanceof NotIndexedError)) throw e
    }
  }

  const circuits = db.prepare('SELECT processor, id FROM circuits WHERE netlist_id IS NOT NULL ORDER BY processor, id').all() as {
    processor: string
    id: number
  }[]
  for (const [i, c] of circuits.entries()) {
    add({ kind: 'circuit', processor: c.processor, id: c.id })
    if ((i + 1) % 2000 === 0) log(`merkle: ${i + 1}/${circuits.length} circuits`)
  }
  for (const p of db.prepare('SELECT address FROM processors ORDER BY address').all() as { address: string }[]) {
    add({ kind: 'processor', address: p.address })
  }

  const rows: LeafRow[] = [...leaves.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([subject_id, leaf]) => ({ subject_id, leaf }))
  const root = rootOf(buildLevels(rows.map((r) => r.leaf)))

  transaction(db, () => {
    db.exec('DROP TABLE IF EXISTS merkle_leaves; CREATE TABLE merkle_leaves (subject_id TEXT PRIMARY KEY, leaf TEXT NOT NULL) WITHOUT ROWID')
    const insert = db.prepare('INSERT INTO merkle_leaves (subject_id, leaf) VALUES (?, ?)')
    for (const r of rows) insert.run(r.subject_id, r.leaf)
    setMeta(db, 'merkle_scheme', ANCHOR_SCHEME)
    setMeta(db, 'merkle_root', root)
    setMeta(db, 'merkle_block', String(snapshotBlock))
    setMeta(db, 'merkle_leaves', String(rows.length))
    setMeta(db, 'merkle_provenance', JSON.stringify(provenance))
  })
  log(`merkle: ${rows.length} leaves, root ${root}, snapshot block ${snapshotBlock}`)
  return { root, snapshotBlock, leaves: rows.length }
}

/** The stored leaves in tree order (subject id ascending), or undefined when the snapshot has no Merkle tree. */
export function readMerkleLeaves(db: DatabaseSync): { root: string; snapshotBlock: number; rows: LeafRow[] } | undefined {
  const root = getMeta(db, 'merkle_root')
  const block = getMeta(db, 'merkle_block')
  if (!root || !block) return undefined
  try {
    const rows = db.prepare('SELECT subject_id, leaf FROM merkle_leaves ORDER BY subject_id').all() as unknown as LeafRow[]
    return rows.length ? { root, snapshotBlock: Number(block), rows } : undefined
  } catch {
    return undefined
  }
}
