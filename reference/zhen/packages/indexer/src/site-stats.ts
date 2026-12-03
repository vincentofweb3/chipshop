// Headline numbers for the site, computed from the snapshot. The web app reads them from a precomputed JSON file
// (apps/web/data/stats.json, written by scripts/write-site-json.mjs at refresh time) and only falls back to this when
// the file is missing or belongs to a different snapshot.

import type { DatabaseSync } from 'node:sqlite'
import { getMeta } from './db.js'
import { COMMON_TEMPLATE_MIN_WALLETS, KNOWN_PROCESSORS } from './verdict.js'

export interface ProvenanceCounts {
  readonly origin: number
  readonly referenceDesign: number
  readonly commonTemplate: number
  readonly ownRemint: number
  readonly trivialDesign: number
  readonly duplicate: number
}

export interface IndexStats {
  block: number
  processors: number
  circuits: number
  uniqueNetlists: number
  copiedCircuits: number
  /** Circuits that repeat a netlist an earlier circuit already carries (each group's first circuit excluded). */
  copies: number
  referenceNetlists: number
  referenceCircuits: number
  referenceRepeats: number
  templateNetlists: number
  templateCircuits: number
  templateRepeats: number
  duplicates: number
  /** Six mutually exclusive provenance readings covering every indexed circuit. */
  provenance: ProvenanceCounts
  twinGroups: number
  podDesigns: number
  podFailing: number
  nameGroups: number
  podLookalikes: number
}

/** Reads the six provenance verdict counts stored with the Merkle tree; undefined on older snapshots without merkle_provenance. */
function readMerkleProvenance(db: DatabaseSync): ProvenanceCounts | undefined {
  try {
    const raw = getMeta(db, 'merkle_provenance')
    if (!raw) return undefined
    const p = JSON.parse(raw) as Record<string, unknown>
    const n = (k: string): number => (typeof p[k] === 'number' && Number.isFinite(p[k]) ? (p[k] as number) : 0)
    return {
      origin: n('ORIGIN'),
      referenceDesign: n('REFERENCE_DESIGN'),
      commonTemplate: n('COMMON_TEMPLATE'),
      ownRemint: n('OWN_REMINT'),
      trivialDesign: n('TRIVIAL_DESIGN'),
      duplicate: n('DUPLICATE'),
    }
  } catch {
    return undefined
  }
}

/** Full-table scans over every circuit: run once per snapshot at refresh time, not per request. */
export function computeSiteStats(db: DatabaseSync): IndexStats {
  const one = (sql: string, ...args: (string | number)[]): number => Number(Object.values(db.prepare(sql).get(...args) as object)[0] ?? 0)
  const pod = Object.keys(KNOWN_PROCESSORS)[0]!
  const circuits = one('SELECT COUNT(*) FROM circuits WHERE missing IS NULL')
  const uniqueNetlists = one('SELECT COUNT(*) FROM netlists')
  const copies = one('SELECT COALESCE(SUM(n - 1), 0) FROM (SELECT COUNT(*) AS n FROM circuits WHERE netlist_id IS NOT NULL AND missing IS NULL GROUP BY netlist_id)')
  const ref = db
    .prepare(
      `SELECT COUNT(*) AS netlists, COALESCE(SUM(n), 0) AS circuits, COALESCE(SUM(n - 1), 0) AS repeats
       FROM (
         SELECT c.netlist_id, COUNT(*) AS n
         FROM circuits c
         WHERE c.netlist_id IS NOT NULL AND c.missing IS NULL
           AND EXISTS (
             SELECT 1 FROM pod_designs d JOIN pod_tasks t ON t.id = d.task_id
             WHERE d.netlist_id = c.netlist_id AND d.passes = 1 AND t.cref IS NOT NULL AND d.cost = t.cref
           )
         GROUP BY c.netlist_id
       )`,
    )
    .get() as { netlists: number; circuits: number; repeats: number }
  const tpl = db
    .prepare(
      `SELECT COUNT(*) AS netlists, COALESCE(SUM(n), 0) AS circuits, COALESCE(SUM(n - 1), 0) AS repeats
       FROM (
         SELECT c.netlist_id, COUNT(*) AS n, COUNT(DISTINCT c.owner) AS w, COUNT(DISTINCT c.processor) AS p,
                SUM(CASE WHEN pc.circuit_id IS NOT NULL THEN 1 ELSE 0 END) AS pod
         FROM circuits c
         LEFT JOIN pod_circuits pc ON pc.processor = c.processor AND pc.circuit_id = c.id
         WHERE c.netlist_id IS NOT NULL AND c.missing IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM pod_designs d JOIN pod_tasks t ON t.id = d.task_id
             WHERE d.netlist_id = c.netlist_id AND d.passes = 1 AND t.cref IS NOT NULL AND d.cost = t.cref
           )
         GROUP BY c.netlist_id
         HAVING w >= ? AND (p >= 2 OR pod = 0)
       )`,
    )
    .get(COMMON_TEMPLATE_MIN_WALLETS) as { netlists: number; circuits: number; repeats: number }
  const referenceRepeats = Number(ref.repeats)
  const templateRepeats = Number(tpl.repeats)
  const fallbackDuplicates = Math.max(0, copies - referenceRepeats - templateRepeats)
  const metaProv = readMerkleProvenance(db)
  const provenance: ProvenanceCounts = metaProv ?? {
    origin: uniqueNetlists,
    referenceDesign: referenceRepeats,
    commonTemplate: templateRepeats,
    ownRemint: 0,
    trivialDesign: 0,
    duplicate: fallbackDuplicates,
  }
  return {
    block: Number(getMeta(db, 'last_sync_block') ?? 0),
    processors: one('SELECT COUNT(*) FROM processors'),
    circuits,
    uniqueNetlists,
    copies,
    referenceNetlists: Number(ref.netlists),
    referenceCircuits: Number(ref.circuits),
    referenceRepeats,
    templateNetlists: Number(tpl.netlists),
    templateCircuits: Number(tpl.circuits),
    templateRepeats,
    // Counted from the public verdicts when the snapshot has them, so the landing page matches what each page says.
    duplicates: provenance.duplicate,
    provenance,
    copiedCircuits: one('SELECT COALESCE(SUM(n), 0) FROM (SELECT COUNT(*) AS n FROM circuits WHERE netlist_id IS NOT NULL GROUP BY netlist_id HAVING n > 1)'),
    twinGroups: one('SELECT COUNT(*) FROM (SELECT fp_hash FROM netlists WHERE fp_hash IS NOT NULL GROUP BY fp_hash HAVING COUNT(*) > 1)'),
    podDesigns: one('SELECT COUNT(*) FROM pod_designs'),
    podFailing: one('SELECT COUNT(*) FROM pod_designs WHERE passes = 0'),
    nameGroups: one("SELECT COUNT(*) FROM (SELECT name_norm FROM processors WHERE name_norm IS NOT NULL AND name_norm <> '' GROUP BY name_norm HAVING COUNT(*) > 1)"),
    podLookalikes: one(
      `SELECT COUNT(*) FROM processors p, processors o WHERE o.address = ? AND p.name_norm = o.name_norm
       AND p.address <> o.address AND p.creator IS NOT NULL AND p.creator <> o.creator`,
      pod,
    ),
  }
}
