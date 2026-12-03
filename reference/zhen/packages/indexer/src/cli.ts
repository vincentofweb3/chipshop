#!/usr/bin/env node
// zhen-index sync | logs | creators | stats | taper <processor> <id>
// Options: --db <path> (default data/zhen.db), --rpc <url> (default ZHEN_RPC or rpc.xlayer.tech),
//          --only <addr,addr>, --no-fabx

import { mkdirSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { firstTaper, processorCreator } from './attribution.js'
import { getMeta, openDb } from './db.js'
import { applyHolders, scanBadges, scanLogs, scanMints } from './logscan.js'
import { buildMerkle } from './merkle.js'
import { JsonRpc } from './rpc.js'
import { sync } from './sync.js'
import { TapeOutReader } from './tapeout.js'
import { check } from './verdict.js'
import type { Subject } from './verdict.js'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    db: { type: 'string', default: 'data/zhen.db' },
    rpc: { type: 'string', default: process.env.ZHEN_RPC ?? 'https://rpc.xlayer.tech' },
    only: { type: 'string' },
    from: { type: 'string' },
    to: { type: 'string' },
    'no-fabx': { type: 'boolean', default: false },
  },
})

const log = (m: string): void => {
  process.stderr.write(`[${new Date().toISOString().slice(11, 19)}] ${m}\n`)
}

async function activeUrls(primary: string): Promise<string[]> {
  const urls = [primary]
  if (process.env.ZHEN_RPC_POOL) {
    for (const u of process.env.ZHEN_RPC_POOL.split(',').map((s) => s.trim()).filter(Boolean)) {
      if (!urls.includes(u)) urls.push(u)
    }
  }
  // Hosts only: a private endpoint carries its API key in the path, and CI logs can be public.
  log(`rpc pool: ${urls.map((u) => new URL(u).host).join(', ')}`)
  return urls
}

async function main(): Promise<void> {
  const [command, ...args] = positionals
  mkdirSync(dirname(values.db), { recursive: true })
  const db = openDb(values.db)
  const rpc = new JsonRpc({ url: values.rpc })
  const head = (): Promise<number> => rpc.call<string>('eth_blockNumber', []).then((h) => Number(BigInt(h)))

  if (command === 'logs') {
    const urls = await activeUrls(values.rpc)
    const workers = Array.from({ length: 4 }, (_, i) => new JsonRpc({ url: urls[i % urls.length]!, minIntervalMs: 150, maxRetries: 15 }))
    const report = await scanLogs(db, workers, { to: await head(), log })
    const holdersUpdated = applyHolders(db)
    process.stdout.write(`${JSON.stringify({ ...report, holdersUpdated }, null, 2)}\n`)
  } else if (command === 'mints') {
    // Mints before `logs_from` (where the transfer history starts), so every circuit's minter is known.
    const upTo = Number(getMeta(db, 'logs_from') ?? (await head())) - 1
    const report = await scanMints(db, rpc, { to: upTo, log })
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  } else if (command === 'creators') {
    const urls = await activeUrls(values.rpc)
    const workers = Array.from({ length: 4 }, (_, i) => new JsonRpc({ url: urls[i % urls.length]!, minIntervalMs: 150, maxRetries: 15 }))
    const missing = (db.prepare('SELECT address FROM processors WHERE creator IS NULL').all() as { address: string }[]).map((r) => r.address)
    const h = await head()
    let next = 0
    let filled = 0
    let failed = 0
    await Promise.all(
      workers.map(async (w) => {
        while (next < missing.length) {
          const p = missing[next++]!
          try {
            if (await processorCreator(db, w, p, h)) filled++
            else failed++
          } catch (e) {
            failed++
            log(`creator ${p}: ${e instanceof Error ? e.message : String(e)}`)
          }
          if ((filled + failed) % 25 === 0) log(`creators: ${filled + failed}/${missing.length}`)
        }
      }),
    )
    log(`creators: ${filled} filled, ${failed} not found, of ${missing.length} missing`)
  } else if (command === 'badges') {
    const urls = await activeUrls(values.rpc)
    const workers = Array.from({ length: 2 }, (_, i) => new JsonRpc({ url: urls[i % urls.length]!, minIntervalMs: 350, maxRetries: 15 }))
    const report = await scanBadges(db, workers, {
      to: values.to ? Number(values.to) : await head(),
      ...(values.from ? { fromBlock: Number(values.from) } : {}),
      log,
    })
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  } else if (command === 'sync') {
    const reader = new TapeOutReader(rpc, await head())
    const only = values.only?.split(',').map((a) => a.trim().toLowerCase())
    const report = await sync({ db, reader, log, ...(only ? { only } : {}), fabx: !values['no-fabx'] })
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  } else if (command === 'stats') {
    const one = (sql: string): unknown => Object.values(db.prepare(sql).get() as object)[0]
    const stats = {
      lastSyncBlock: getMeta(db, 'last_sync_block') ?? null,
      podBlock: getMeta(db, 'pod_block') ?? null,
      processors: one('SELECT COUNT(*) FROM processors'),
      processorsFullySynced: one('SELECT COUNT(*) FROM processors WHERE synced_id >= next_id - 1'),
      circuits: one('SELECT COUNT(*) FROM circuits WHERE missing IS NULL'),
      missingCircuits: one('SELECT COUNT(*) FROM circuits WHERE missing IS NOT NULL'),
      uniqueNetlists: one('SELECT COUNT(*) FROM netlists'),
      circuitsInDuplicateGroups: one(
        'SELECT COALESCE(SUM(n), 0) FROM (SELECT COUNT(*) AS n FROM circuits WHERE netlist_id IS NOT NULL GROUP BY netlist_id HAVING n > 1)',
      ),
      netlistsWithRef: one('SELECT COUNT(*) FROM netlists WHERE has_ref = 1'),
      fingerprints: db.prepare('SELECT fp_kind AS kind, COUNT(*) AS n FROM netlists GROUP BY fp_kind').all(),
      nameCloneGroups: one(
        "SELECT COUNT(*) FROM (SELECT name_norm FROM processors WHERE name_norm IS NOT NULL AND name_norm <> '' GROUP BY name_norm HAVING COUNT(*) > 1)",
      ),
      podCircuits: one('SELECT COUNT(*) FROM pod_circuits'),
      badges: one('SELECT COUNT(*) FROM badges'),
    }
    process.stdout.write(`${JSON.stringify(stats, null, 2)}\n`)
  } else if (command === 'taper') {
    const [processor, id] = args
    if (!processor || !id) throw new Error('usage: zhen-index taper <processor> <id>')
    const t = await firstTaper(db, rpc, processor, Number(id), await head())
    process.stdout.write(`${JSON.stringify(t ?? null, null, 2)}\n`)
  } else if (command === 'snapshot') {
    // Read-only copy for the web app: compacted, rollback journal (not WAL), so it opens from read-only storage.
    const [out] = args
    if (!out) throw new Error('usage: zhen-index snapshot <out.db>')
    mkdirSync(dirname(out), { recursive: true })
    rmSync(out, { force: true })
    db.prepare('VACUUM INTO ?').run(out)
    const copy = new DatabaseSync(out)
    copy.exec('PRAGMA journal_mode = DELETE')
    copy.close()
    process.stdout.write(`snapshot written: ${out}\n`)
  } else if (command === 'merkle') {
    // Build the Merkle tree over every public verdict and store it in the db. Run before `snapshot`.
    process.stdout.write(`${JSON.stringify(buildMerkle(db, log), null, 2)}\n`)
  } else if (command === 'verdict') {
    // verdict <processor> [id]  |  verdict netlist <netlistId> [fpHash] [cost]
    const [a, b, c, d] = args
    if (!a) throw new Error('usage: zhen-index verdict <processor> [id] | verdict netlist <netlistId> [fpHash] [cost]')
    const subject: Subject =
      a === 'netlist'
        ? { kind: 'netlist', netlistId: b ?? '', ...(c ? { fpHash: c } : {}), ...(d ? { cost: Number(d) } : {}) }
        : b
          ? { kind: 'circuit', processor: a, id: Number(b) }
          : { kind: 'processor', address: a }
    process.stdout.write(`${JSON.stringify(check(db, subject), null, 2)}\n`)
  } else {
    throw new Error('usage: zhen-index <sync|logs|creators|badges|stats|taper|merkle|snapshot|verdict> [--db path] [--rpc url] [--only a,b] [--no-fabx]')
  }
  db.close()
}

main().catch((e: unknown) => {
  log(e instanceof Error ? (e.stack ?? e.message) : String(e))
  process.exitCode = 1
})
