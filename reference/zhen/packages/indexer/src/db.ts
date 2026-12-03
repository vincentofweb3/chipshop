// SQLite store (node:sqlite, no native dependency).
// ponytail: single-file SQLite; move to Postgres (same tables) when the API needs a shared database.

import { DatabaseSync } from 'node:sqlite'

const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE processors (
    address      TEXT PRIMARY KEY,
    idx          INTEGER NOT NULL UNIQUE,
    name         TEXT,
    name_norm    TEXT,
    next_id      INTEGER NOT NULL DEFAULT 1,
    synced_id    INTEGER NOT NULL DEFAULT 0,
    created_block INTEGER,
    creator      TEXT
  );
  CREATE INDEX processors_name_norm ON processors(name_norm);

  CREATE TABLE netlists (
    netlist_id   TEXT PRIMARY KEY,
    bytes        BLOB NOT NULL,
    n_in         INTEGER NOT NULL,
    n_out        INTEGER NOT NULL,
    has_ref      INTEGER NOT NULL,
    fp_kind      TEXT,
    fp_hash      TEXT,
    fp_error     TEXT
  );
  CREATE INDEX netlists_fp ON netlists(fp_hash);

  CREATE TABLE circuits (
    processor    TEXT NOT NULL,
    id           INTEGER NOT NULL,
    netlist_id   TEXT,
    n_state      INTEGER,
    gate_count   INTEGER,
    owner        TEXT,
    missing      TEXT,
    indexed_block INTEGER NOT NULL,
    PRIMARY KEY (processor, id)
  );
  CREATE INDEX circuits_netlist ON circuits(netlist_id);
  CREATE INDEX circuits_owner ON circuits(owner);

  CREATE TABLE pod_tasks (
    id INTEGER PRIMARY KEY, name TEXT, kind TEXT, n_in INTEGER, n_out INTEGER, cycles INTEGER, cref INTEGER, raw TEXT NOT NULL
  );

  CREATE TABLE pod_circuits (
    processor TEXT NOT NULL, circuit_id INTEGER NOT NULL, task_id INTEGER NOT NULL,
    start_block INTEGER NOT NULL, miner TEXT NOT NULL,
    PRIMARY KEY (processor, circuit_id)
  );
  CREATE INDEX pod_circuits_task ON pod_circuits(task_id);

  CREATE TABLE tapers (
    processor TEXT NOT NULL, id INTEGER NOT NULL,
    block INTEGER NOT NULL, tx TEXT NOT NULL, taper TEXT NOT NULL, timestamp INTEGER NOT NULL,
    PRIMARY KEY (processor, id)
  );

  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `,
  `
  -- FabX test vectors and per-design results, so PoD ranking only counts designs that pass.
  CREATE TABLE pod_vectors (
    task_id INTEGER NOT NULL, idx INTEGER NOT NULL, input BLOB NOT NULL, expected BLOB NOT NULL,
    PRIMARY KEY (task_id, idx)
  );
  -- 1 when every vector expects the same output: the vectors cannot tell real designs from constants.
  ALTER TABLE pod_tasks ADD COLUMN degenerate INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE pod_designs (
    netlist_id TEXT NOT NULL, task_id INTEGER NOT NULL,
    cost INTEGER, passes INTEGER NOT NULL, failed_vector INTEGER, error TEXT,
    PRIMARY KEY (netlist_id, task_id)
  );
  `,
  `
  -- Circuit mints and transfers and factory events, from meta 'logs_from' (where holders were last read by sync) on.
  -- Filled by scanLogs, resumable from meta 'logs_block'.
  CREATE TABLE transfers (
    processor TEXT NOT NULL, id INTEGER NOT NULL, from_addr TEXT NOT NULL, to_addr TEXT NOT NULL,
    block INTEGER NOT NULL, tx TEXT NOT NULL, log_index INTEGER NOT NULL,
    PRIMARY KEY (tx, log_index)
  );
  CREATE INDEX transfers_circuit ON transfers(processor, id, block);

  CREATE TABLE factory_logs (
    block INTEGER NOT NULL, tx TEXT NOT NULL, log_index INTEGER NOT NULL, topics TEXT NOT NULL, data TEXT NOT NULL,
    PRIMARY KEY (tx, log_index)
  );
  `,
  `
  -- ZhenRegistry seller badges indexed from Attested/Revoked logs + badgeOf() state.
  CREATE TABLE badges (
    subject        TEXT PRIMARY KEY,
    seller         TEXT NOT NULL,
    kind           INTEGER NOT NULL,
    level          INTEGER NOT NULL,
    verdict_hash   TEXT NOT NULL,
    checked_block  INTEGER NOT NULL,
    issued_block   INTEGER NOT NULL,
    revoked        INTEGER NOT NULL DEFAULT 0,
    processor      TEXT,
    circuit_id     INTEGER,
    tx             TEXT
  );
  CREATE INDEX badges_issued ON badges(issued_block DESC);
  `,
]

export interface ProcessorRow {
  address: string
  idx: number
  name: string | null
  name_norm: string | null
  next_id: number
  synced_id: number
  created_block: number | null
  creator: string | null
}

export interface NetlistRow {
  netlist_id: string
  bytes: Uint8Array
  n_in: number
  n_out: number
  has_ref: number
  fp_kind: string | null
  fp_hash: string | null
  fp_error: string | null
}

export interface BadgeRow {
  subject: string
  seller: string
  kind: number
  level: number
  verdict_hash: string
  checked_block: number
  issued_block: number
  revoked: number
  processor: string | null
  circuit_id: number | null
  tx: string | null
}

export function openDb(path: string): DatabaseSync {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  const version = Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version)
  for (let v = version; v < MIGRATIONS.length; v++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[v]!)
      db.exec(`PRAGMA user_version = ${v + 1}`)
    })
  }
  return db
}

/** Run fn in one transaction; rolls back and rethrows on error. */
export function transaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN')
  try {
    const out = fn()
    db.exec('COMMIT')
    return out
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export const getMeta = (db: DatabaseSync, key: string): string | undefined =>
  (db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined)?.value

export const setMeta = (db: DatabaseSync, key: string, value: string): void => {
  db.prepare('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
}
