// Zhen verdicts: what a buyer should know about a circuit, a raw netlist or a processor before paying.
// Pure reads over the local index; every verdict states the block it was checked at.

import type { DatabaseSync } from 'node:sqlite'
import { keccak_256 } from '@noble/hashes/sha3.js'
import {
  IllFormedNetlistError,
  bytesToHex,
  decodeNetlist,
  functionalFingerprint,
  linkCircuit,
  loadCircuit,
  netlistId,
  normalizeName,
} from '@zhen/core'
import type { Circuit, CircuitCache, StoredCircuit } from '@zhen/core'
import { getMeta } from './db.js'
import { POD_PROCESSOR } from './tapeout.js'
import type { TapeOutReader } from './tapeout.js'

export type Severity = 'info' | 'caution' | 'danger'
export type Level = 'clear' | 'caution' | 'danger'

export interface Finding {
  readonly code: string
  readonly severity: Severity
  readonly title: string
  readonly detail: string
  readonly data: Readonly<Record<string, unknown>>
}

export type Subject =
  | { readonly kind: 'circuit'; readonly processor: string; readonly id: number }
  /** Hashes computed client-side by @zhen/core; the netlist itself never reaches the server. */
  | { readonly kind: 'netlist'; readonly netlistId: string; readonly fpHash?: string; readonly cost?: number }
  | { readonly kind: 'processor'; readonly address: string }

export interface Verdict {
  readonly subject: Subject
  readonly level: Level
  readonly checkedAtBlock: number
  readonly findings: readonly Finding[]
  /** keccak256 of the canonical verdict; what a Zhen badge signs. */
  readonly verdictHash: string
}

export class NotIndexedError extends Error {
  override readonly name = 'NotIndexedError'
}

/** Processors whose name others must not reuse. */
export const KNOWN_PROCESSORS: Readonly<Record<string, string>> = { [POD_PROCESSOR]: 'FabX PoD processor (FAB-Genisis)' }

/**
 * Zhen only sees taped-out (public) netlists. FabX PoD designs are committed as a sealed hash first and revealed
 * later, so "no match" never means "nobody submitted this earlier". Every finding that speaks about originality or
 * rank carries this note. See docs/claims.md.
 */
export const SEALED_NOTE = 'Designs still sealed in a FabX commitment are not visible until revealed.'

const short = (a: string): string => `${a.slice(0, 6)}…${a.slice(-4)}`
const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

// ---------------------------------------------------------------- processor

interface ProcessorInfo {
  address: string
  idx: number
  name: string | null
  name_norm: string | null
  next_id: number
  /** Deployer wallet; null until syncCreators has looked it up. */
  creator: string | null
}

function processorRow(db: DatabaseSync, address: string): ProcessorInfo {
  const row = db.prepare('SELECT address, idx, name, name_norm, next_id, creator FROM processors WHERE address = ?').get(address)
  if (!row) throw new NotIndexedError(`processor ${address} is not indexed`)
  return row as unknown as ProcessorInfo
}

/** Minimum distinct holder wallets for a netlist to be treated as a common template when shared across processors or outside PoD. */
export const COMMON_TEMPLATE_MIN_WALLETS = 10

/** Heuristic separating widely shared starter/reference templates from PoD copy-mining clusters. */
export function isCommonTemplateStats(s: { wallets: number; processors: number; podCircuits: number }): boolean {
  return s.wallets >= COMMON_TEMPLATE_MIN_WALLETS && (s.processors >= 2 || s.podCircuits === 0)
}

/** At or below this many gates, two wallets reaching the same bytes is ordinary coincidence, so a match proves no copying. */
export const TRIVIAL_MAX_GATES = 4

/** Gate count of a taped-out netlist (every holder of the same bytes reports the same number). */
function gateCountOf(db: DatabaseSync, netlistId: string): number | null {
  const row = db.prepare('SELECT gate_count AS g FROM circuits WHERE netlist_id = ? AND gate_count IS NOT NULL LIMIT 1').get(netlistId) as { g: number } | undefined
  return row ? Number(row.g) : null
}

const isTrivial = (gates: number | null): boolean => gates != null && gates <= TRIVIAL_MAX_GATES

/** Provenance verdicts that already say "not a copy"; a functional twin next to them would only muddy it. */
const calmProvenance = (code: string, trivial: boolean): boolean =>
  trivial || code === 'COMMON_TEMPLATE' || code === 'REFERENCE_DESIGN' || code === 'OWN_REMINT'

/** Name findings. Only processors from a different, known deployer count as look-alikes. */
function nameFindings(p: ProcessorInfo, same: ProcessorInfo[]): Finding[] {
  const out: Finding[] = []
  const mine = (s: ProcessorInfo): boolean => p.creator !== null && s.creator === p.creator
  const others = same.filter((s) => !mine(s))
  const ours = same.filter(mine)
  const unsure = p.creator === null || others.some((s) => s.creator === null)
  const many = others.length !== 1
  const from = unsure ? (many ? 'other or unconfirmed deployers' : 'another or unconfirmed deployer') : many ? 'other deployers' : 'another deployer'
  const data = {
    name: p.name,
    deployer: p.creator,
    others: same.map((s) => ({ address: s.address, index: s.idx, deployer: s.creator, circuits: Math.max(0, s.next_id - 1) })),
  }
  const official = others.find((s) => KNOWN_PROCESSORS[s.address])
  const earlier = others.filter((s) => s.idx < p.idx)
  if (KNOWN_PROCESSORS[p.address]) {
    out.push({
      code: 'OFFICIAL_PROCESSOR',
      severity: 'info',
      title: `This is the ${KNOWN_PROCESSORS[p.address]}`,
      detail: others.length > 0 ? `${plural(others.length, 'processor')} from ${from} ${others.length === 1 ? 'shares' : 'share'} its name: ${others.map((s) => short(s.address)).join(', ')}.` : 'No other processor shares its name.',
      data,
    })
  } else if (official) {
    const proven = p.creator !== null && official.creator !== null
    out.push({
      code: 'IMPERSONATES_KNOWN',
      severity: proven ? 'danger' : 'caution',
      title: proven ? `Same name as ${KNOWN_PROCESSORS[official.address]}, different deployer` : `Shares its name with the ${KNOWN_PROCESSORS[official.address]}`,
      detail: proven
        ? `The known processor is ${official.address}, deployed by ${short(official.creator!)}. This one was deployed by ${short(p.creator!)}.`
        : `The known processor is ${official.address}. The deployer of this one is not confirmed yet.`,
      data: { ...data, official: official.address },
    })
  } else if (earlier.length > 0) {
    out.push({
      code: 'NAME_SHARED_EARLIER',
      severity: 'caution',
      title: `Shares its name with ${plural(earlier.length, 'earlier processor')} from ${from}`,
      detail: `The first is ${earlier[0]!.address} (processor #${earlier[0]!.idx}). Names can repeat on TapeOut; check the address.`,
      data,
    })
  } else if (others.length > 0) {
    out.push({
      code: 'NAME_SHARED_LATER',
      severity: 'info',
      title: `First to use this name; ${plural(others.length, 'later processor')} from ${from} ${others.length === 1 ? 'shares' : 'share'} it`,
      detail: `Others: ${others.map((s) => short(s.address)).join(', ')}.`,
      data,
    })
  }
  if (ours.length > 0) {
    out.push({
      code: 'SAME_DEPLOYER',
      severity: 'info',
      title: `The same deployer runs ${plural(ours.length, 'other processor')} with this name`,
      detail: `Redeploys by ${short(p.creator!)}: ${ours.map((s) => short(s.address)).join(', ')}.`,
      data,
    })
  }
  return out
}

interface KnownName {
  address: string
  name: string
  norm: string
  creator: string | null
}

/** Names of the known processors as stored in the index, normalised. */
function knownNames(db: DatabaseSync): KnownName[] {
  const out: KnownName[] = []
  for (const address of Object.keys(KNOWN_PROCESSORS)) {
    const r = db.prepare('SELECT name, name_norm, creator FROM processors WHERE address = ?').get(address) as
      | { name: string | null; name_norm: string | null; creator: string | null }
      | undefined
    if (r?.name && r.name_norm && r.name_norm.length >= 6) out.push({ address, name: r.name, norm: r.name_norm, creator: r.creator })
  }
  return out
}

/** The deployer differs from the known one, or at least one side is unconfirmed (then it cannot be ruled out). */
const otherDeployer = (a: string | null, b: string | null): boolean => a === null || b === null || a !== b

/**
 * A suffix, a tag or a look-alike character must not let a known name slip past. Names that contain a known name are
 * compared by deployer, and a deployer that already published such a name is shown on its other processors too.
 */
function lookalikeFindings(db: DatabaseSync, p: ProcessorInfo): Finding[] {
  if (!p.name_norm || KNOWN_PROCESSORS[p.address]) return []
  const known = knownNames(db)
  const hit = known.find((k) => p.name_norm!.includes(k.norm) && otherDeployer(p.creator, k.creator))
  if (hit && p.name_norm === hit.norm) return [] // an exact name match is reported by nameFindings
  const out: Finding[] = []
  if (hit) {
    out.push({
      code: 'NAME_CONTAINS_KNOWN',
      severity: 'caution',
      title: `Its name contains ${hit.name}, from a different deployer`,
      detail: `The processor named ${hit.name} is ${hit.address}; this one has extra characters in its name and a ${p.creator === null ? 'deployer that is not confirmed yet' : `different deployer (${short(p.creator)})`}.`,
      data: { name: p.name, deployer: p.creator, known: hit.address },
    })
  }
  if (p.creator === null) return out
  const siblings = (
    db
      .prepare('SELECT address, idx, name, name_norm FROM processors WHERE creator = ? AND address <> ? ORDER BY idx')
      .all(p.creator, p.address) as { address: string; idx: number; name: string | null; name_norm: string | null }[]
  ).filter((r) => r.name_norm !== null && known.some((k) => r.name_norm!.includes(k.norm) && otherDeployer(p.creator, k.creator)))
  if (siblings.length > 0) {
    out.push({
      code: 'NAME_DEPLOYER_LOOKALIKES',
      severity: 'caution',
      title: `This deployer also deployed ${plural(siblings.length, 'processor')} that ${siblings.length === 1 ? 'reuses' : 'reuse'} a known name`,
      detail: `Others: ${siblings.slice(0, 5).map((x) => `${short(x.address)} (${x.name ?? 'unnamed'})`).join(', ')}. Check the deployer before trusting a name.`,
      data: { deployer: p.creator, others: siblings.map((x) => ({ address: x.address, index: x.idx, name: x.name })) },
    })
  }
  return out
}

const NAME_CODES: ReadonlySet<string> = new Set([
  'OFFICIAL_PROCESSOR',
  'IMPERSONATES_KNOWN',
  'NAME_SHARED_EARLIER',
  'NAME_SHARED_LATER',
  'SAME_DEPLOYER',
  'NAME_CONTAINS_KNOWN',
  'NAME_DEPLOYER_LOOKALIKES',
])

/** A processor with no name concern still says why it reads clear, in one sentence. */
function withNameReason(findings: Finding[]): Finding[] {
  if (findings.some((f) => NAME_CODES.has(f.code))) return findings
  return [
    {
      code: 'NAME_CLEAR',
      severity: 'info',
      title: 'No name conflict found',
      detail: 'No other processor shares this name, and its name does not contain a known processor name.',
      data: {},
    },
    ...findings,
  ]
}

export function processorFindings(db: DatabaseSync, address: string): Finding[] {
  const p = processorRow(db, address.toLowerCase())
  const circuits = Math.max(0, p.next_id - 1) // nextId() is 0 on processors that were never initialized
  const same = p.name_norm
    ? (db
        .prepare('SELECT address, idx, name, name_norm, next_id, creator FROM processors WHERE name_norm = ? AND address <> ? ORDER BY idx')
        .all(p.name_norm, p.address) as unknown as ProcessorInfo[])
    : []
  const out = [...nameFindings(p, same), ...lookalikeFindings(db, p)]
  if (circuits === 0) {
    out.push({ code: 'NO_CIRCUITS', severity: 'info', title: 'No circuits taped out yet', detail: 'Nothing on this processor has been built.', data: {} })
  }
  return out
}

// ---------------------------------------------------------------- copies and twins

interface Holder {
  processor: string
  idx: number
  id: number
  owner: string | null
  /** Who minted it; decides own re-mints, because a holder changes when a circuit is sold. */
  minter: string | null
}

/** The wallet a circuit was minted to: the first mint Transfer, which never changes. Falls back to the holder when the mint is not in the index. */
const minterSql = (alias: string): string =>
  `COALESCE((SELECT t.to_addr FROM transfers t WHERE t.processor = ${alias}.processor AND t.id = ${alias}.id
     AND t.from_addr = '0x0000000000000000000000000000000000000000' ORDER BY t.block, t.log_index LIMIT 1), ${alias}.owner)`


function holdersOf(db: DatabaseSync, netlistId: string): Holder[] {
  return db
    .prepare(
      `SELECT c.processor, p.idx, c.id, c.owner, ${minterSql('c')} AS minter FROM circuits c JOIN processors p ON p.address = c.processor
       WHERE c.netlist_id = ? AND c.missing IS NULL ORDER BY p.idx, c.id`,
    )
    .all(netlistId) as unknown as Holder[]
}

function netlistPodCount(db: DatabaseSync, netlistId: string): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS n FROM circuits c JOIN pod_circuits pc ON pc.processor = c.processor AND pc.circuit_id = c.id
       WHERE c.netlist_id = ? AND c.missing IS NULL`,
    )
    .get(netlistId) as { n: number } | undefined
  return Number(row?.n ?? 0)
}

/** First non-degenerate PoD task whose reference cost (Cref) equals a passing design of this netlist, if any. */
export function referenceTaskForNetlist(
  db: DatabaseSync,
  netlistId: string,
): { taskId: number; code: string; cref: number } | undefined {
  const row = db
    .prepare(
      `SELECT t.id, t.name, t.cref FROM pod_designs d JOIN pod_tasks t ON t.id = d.task_id
       WHERE d.netlist_id = ? AND d.passes = 1 AND t.cref IS NOT NULL AND d.cost = t.cref
       ORDER BY t.id LIMIT 1`,
    )
    .get(netlistId) as { id: number; name: string | null; cref: number } | undefined
  if (!row) return undefined
  return { taskId: row.id, code: row.name?.split(' ')[0] ?? `task ${row.id}`, cref: Number(row.cref) }
}

function holderConcentration(holders: readonly Holder[]): { top1WalletSharePct: number; top2WalletSharePct: number } {
  const counts = new Map<string, number>()
  let known = 0
  for (const h of holders) {
    if (!h.owner) continue
    known += 1
    counts.set(h.owner, (counts.get(h.owner) ?? 0) + 1)
  }
  if (known === 0) return { top1WalletSharePct: 0, top2WalletSharePct: 0 }
  const sorted = [...counts.values()].sort((a, b) => b - a)
  const top1 = sorted[0] ?? 0
  const top2 = top1 + (sorted[1] ?? 0)
  return {
    top1WalletSharePct: Math.round((top1 / known) * 100),
    top2WalletSharePct: Math.round((top2 / known) * 100),
  }
}

const concentrationSuffix = (totalCircuits: number, totalWallets: number, top2WalletSharePct: number): string =>
  totalWallets >= 3 && totalCircuits >= 5 ? ` (top 2 wallets hold ${top2WalletSharePct}%)` : ''

const summary = (h: Holder[]): Record<string, unknown> => ({
  circuits: h.length,
  wallets: new Set(h.map((x) => x.owner).filter(Boolean)).size,
  processors: new Set(h.map((x) => x.processor)).size,
  sample: h.slice(0, 5).map((x) => ({ processor: x.processor, id: x.id })),
})

function provenanceFindingForCircuit(
  db: DatabaseSync,
  processor: string,
  id: number,
  netlistId: string,
  liveSelf?: { idx: number; owner: string | null; minter?: string | null },
): Finding {
  const indexed = holdersOf(db, netlistId)
  const others = indexed.filter((h) => !(h.processor === processor && h.id === id))
  const hasSelf = indexed.some((h) => h.processor === processor && h.id === id)
  const allIncludingSelf: Holder[] = hasSelf
    ? indexed
    : [...indexed, { processor, idx: liveSelf?.idx ?? Number.MAX_SAFE_INTEGER, id, owner: liveSelf?.owner ?? null, minter: liveSelf?.minter ?? liveSelf?.owner ?? null }].sort(
        (a, b) => a.idx - b.idx || a.id - b.id,
      )
  const first = allIncludingSelf[0]!
  const totalWallets = new Set(allIncludingSelf.map((x) => x.owner).filter(Boolean)).size
  const totalProcessors = new Set(allIncludingSelf.map((x) => x.processor)).size
  const podCircuits = netlistPodCount(db, netlistId)
  const refTask = referenceTaskForNetlist(db, netlistId)
  const isTemplate = !refTask && isCommonTemplateStats({ wallets: totalWallets, processors: totalProcessors, podCircuits })
  const { top1WalletSharePct, top2WalletSharePct } = holderConcentration(allIncludingSelf)
  const conc = concentrationSuffix(allIncludingSelf.length, totalWallets, top2WalletSharePct)
  const data = summary(others)
  const gates = gateCountOf(db, netlistId)
  const trivial = isTrivial(gates)
  const selfOwner = allIncludingSelf.find((h) => h.processor === processor && h.id === id)?.minter ?? null
  const sameWalletAsFirst = selfOwner != null && first.minter != null && selfOwner === first.minter

  if (first.processor === processor && first.id === id) {
    if (others.length === 0) {
      return {
        code: 'ORIGIN',
        severity: 'info',
        title: 'Origin design: first public tape-out on X Layer',
        detail: `No other taped-out circuit carries these bytes at this block. ${SEALED_NOTE}`,
        data: { reuseCount: 0, template: false, reference: Boolean(refTask), ...(trivial ? { trivial: true, gates } : {}) },
      }
    }
    if (refTask) {
      return {
        code: 'ORIGIN',
        severity: 'info',
        title: `Origin of ${refTask.code} reference design (C = ${refTask.cref.toLocaleString('en-US')}), reused ${plural(others.length, 'time')}`,
        detail: `First public tape-out matching ${refTask.code}'s reference cost (${refTask.cref.toLocaleString('en-US')}); held by ${plural(totalWallets, 'wallet')}${conc}. ${SEALED_NOTE}`,
        data: { ...data, reuseCount: others.length, template: false, reference: true, task: refTask.code, cref: refTask.cref, top1WalletSharePct, top2WalletSharePct },
      }
    }
    if (isTemplate) {
      return {
        code: 'ORIGIN',
        severity: 'info',
        title: `Origin of a common template, reused ${plural(others.length, 'time')}`,
        detail: `First public tape-out of a design held by ${plural(totalWallets, 'wallet')} across ${plural(totalProcessors, 'processor')}${conc}. ${SEALED_NOTE}`,
        data: { ...data, reuseCount: others.length, template: true, reference: false, top1WalletSharePct, top2WalletSharePct },
      }
    }
    return {
      code: 'ORIGIN',
      severity: 'info',
      title: `Origin design: first public tape-out, duplicated ${plural(others.length, 'time')} later`,
      detail: `Taped out before ${plural(others.length, 'later circuit')} from ${plural(data.wallets as number, 'wallet')} on ${plural(data.processors as number, 'processor')}${conc}.${trivial ? ` At ${plural(gates!, 'gate')} it is too simple for a later match to show copying.` : ''} ${SEALED_NOTE}`,
      data: { ...data, reuseCount: others.length, template: false, reference: false, top1WalletSharePct, top2WalletSharePct, ...(trivial ? { trivial: true, gates } : {}) },
    }
  }

  const earlierSameProc = others.find((h) => h.processor === processor && h.id < id)
  const originLabel = first.processor === processor ? `circuit #${first.id} on this processor` : `${short(first.processor)} #${first.id}`
  const walletsPhrase = plural(totalWallets, 'wallet')
  const shared = {
    ...data,
    totalCircuits: allIncludingSelf.length,
    totalWallets,
    totalProcessors,
    originProcessor: first.processor,
    originId: first.id,
    top1WalletSharePct,
    top2WalletSharePct,
    ...(earlierSameProc ? { firstId: earlierSameProc.id } : {}),
  }

  // One wallet holds every copy of a reference-cost design: its own re-mint, so nothing shows it is "the" reference.
  if (refTask && !(totalWallets === 1 && selfOwner != null)) {
    return {
      code: 'REFERENCE_DESIGN',
      severity: 'info',
      title: `Uses the known reference design for ${refTask.code} (C = ${refTask.cref.toLocaleString('en-US')})`,
      detail: `Its cost equals ${refTask.code}'s reference cost, so it is read as the reference design and not as a copy; first public tape-out was ${originLabel}, held across ${plural(allIncludingSelf.length, 'circuit')} by ${walletsPhrase}${conc}.`,
      data: { ...shared, task: refTask.code, cref: refTask.cref },
    }
  }

  if (isTemplate) {
    return {
      code: 'COMMON_TEMPLATE',
      severity: 'info',
      title: `Common template held by ${walletsPhrase}`,
      detail: `Held by ${walletsPhrase} across ${plural(totalProcessors, 'processor')}, so it is read as a shared starter and not as a copy; first public tape-out was ${originLabel}, ${plural(allIncludingSelf.length, 'circuit')} in all${conc}.`,
      data: shared,
    }
  }

  if (sameWalletAsFirst) {
    return {
      code: 'OWN_REMINT',
      severity: 'info',
      title: `Re-mint by the wallet that minted ${originLabel}`,
      detail: `The same wallet minted the first public tape-out of this design, so this is that wallet's own re-mint and not a copy${totalWallets > 1 ? `; ${plural(totalWallets - 1, 'other wallet')} also hold${totalWallets === 2 ? 's' : ''} it` : ''}${refTask ? `; its cost equals ${refTask.code}'s reference cost` : ''}.`,
      data: { ...shared, ...(refTask ? { task: refTask.code, cref: refTask.cref } : {}) },
    }
  }

  if (trivial) {
    return {
      code: 'TRIVIAL_DESIGN',
      severity: 'info',
      title: `Too simple to tell a copy from coincidence (${plural(gates!, 'gate')})`,
      detail: `A design this small is often reached independently, so a match with ${originLabel} is not treated as copying; ${plural(others.length, 'other circuit')} from ${plural(data.wallets as number, 'wallet')} carry it${conc}.`,
      data: { ...shared, trivial: true, gates },
    }
  }

  const refId = earlierSameProc ? earlierSameProc.id : first.id
  const differentWallet = selfOwner != null && first.minter != null
  return {
    code: 'DUPLICATE',
    severity: 'caution',
    title:
      first.processor === processor
        ? `Duplicate of circuit #${first.id}, taped out earlier`
        : `Duplicate of ${short(first.processor)} #${first.id}, taped out earlier`,
    detail: `${differentWallet ? 'A different wallet' : 'Another wallet'} taped out these exact bytes first (${originLabel}), and ${plural(others.length, 'other circuit')} from ${plural(data.wallets as number, 'wallet')} carry them${conc}.`,
    data: { ...data, originProcessor: first.processor, originId: first.id, firstId: refId, top1WalletSharePct, top2WalletSharePct },
  }
}

/**
 * Circuits with the same function and different bytes. The earliest design of the group (processor index, then id)
 * gets a calm note; only later ones carry caution, the way byte duplicates respect who came first.
 */
function twinFinding(
  db: DatabaseSync,
  netlistId: string,
  fpHash: string | null,
  fpKind: string | null,
  self?: { idx: number; id: number; owner?: string | null },
): Finding | undefined {
  if (!fpHash) return undefined
  const twins = db
    .prepare(
      `SELECT c.processor, p.idx, c.id, c.owner, ${minterSql('c')} AS minter FROM netlists n JOIN circuits c ON c.netlist_id = n.netlist_id
       JOIN processors p ON p.address = c.processor WHERE n.fp_hash = ? AND n.netlist_id <> ? ORDER BY p.idx, c.id`,
    )
    .all(fpHash, netlistId) as unknown as Holder[]
  if (twins.length === 0) return undefined
  const exhaustive = fpKind === 'exhaustive'
  const first = twins[0]!
  const earliest = self !== undefined && (self.idx < first.idx || (self.idx === first.idx && self.id < first.id))
  // Same wallet minted every twin: its own rewiring, not a copy (mirrors OWN_REMINT).
  const ownRewire = !!self?.owner && twins.every((t) => t.minter === self.owner)
  if (ownRewire && !earliest) {
    return {
      code: 'SAME_FUNCTION',
      severity: 'info',
      title: `Same function as ${plural(twins.length, 'other circuit')} from this wallet: its own earlier design, rewired`,
      detail: exhaustive ? 'Proved on the full truth table. The same wallet taped out the other circuit(s), so this is its own rewiring and not a copy.' : 'Matched on 16,384 sampled simulation steps. The same wallet taped out the other circuit(s), so this is its own rewiring and not a copy.',
      data: { ...summary(twins), proof: exhaustive ? 'truth-table' : 'sampled', ownRewire: true },
    }
  }
  return {
    code: 'SAME_FUNCTION',
    severity: earliest ? 'info' : 'caution',
    title: `${exhaustive ? 'Same function' : 'Same behaviour'} as ${plural(twins.length, 'other circuit')} with different wiring`,
    detail: earliest
      ? exhaustive
        ? 'Proved on the full truth table. This circuit was taped out first, so the others may be rewired copies or independent designs.'
        : 'Matched on 16,384 sampled simulation steps. This circuit was taped out first, so the others may be rewired copies or independent designs.'
      : exhaustive
        ? 'Proved on the full truth table: a rewired copy, or an independent design of the same logic.'
        : 'Matched on 16,384 sampled simulation steps: strong evidence, not proof.',
    data: { ...summary(twins), proof: exhaustive ? 'truth-table' : 'sampled', ...(earliest ? { earliest: true } : {}) },
  }
}

// ---------------------------------------------------------------- PoD

export interface PodDesign {
  netlistId: string
  cost: number | null
  passes: boolean
  failedVector: number | null
  error: string | null
  firstStart: number
  firstId: number
  firstMiner: string
}

/** Every distinct design mined for a task, with its FabX-vector result and first start. */
export function podDesigns(db: DatabaseSync, taskId: number): PodDesign[] {
  const rows = db
    .prepare(
      `SELECT d.netlist_id, d.cost, d.passes, d.failed_vector, d.error, pc.start_block, pc.circuit_id, pc.miner
       FROM pod_designs d JOIN circuits c ON c.netlist_id = d.netlist_id
       JOIN pod_circuits pc ON pc.processor = c.processor AND pc.circuit_id = c.id AND pc.task_id = d.task_id
       WHERE d.task_id = ? AND pc.processor = ? ORDER BY pc.start_block, pc.circuit_id`,
    )
    .all(taskId, POD_PROCESSOR) as unknown as {
    netlist_id: string
    cost: number | null
    passes: number
    failed_vector: number | null
    error: string | null
    start_block: number
    circuit_id: number
    miner: string
  }[]
  const byNetlist = new Map<string, PodDesign>()
  for (const r of rows) {
    if (byNetlist.has(r.netlist_id)) continue
    byNetlist.set(r.netlist_id, {
      netlistId: r.netlist_id,
      cost: r.cost,
      passes: r.passes === 1,
      failedVector: r.failed_vector,
      error: r.error,
      firstStart: r.start_block,
      firstId: r.circuit_id,
      firstMiner: r.miner,
    })
  }
  return [...byNetlist.values()]
}

export function taskRow(db: DatabaseSync, taskId: number): { name: string; degenerate: boolean; cref: number | null } {
  const t = db.prepare('SELECT name, degenerate, cref FROM pod_tasks WHERE id = ?').get(taskId) as
    | { name: string; degenerate: number; cref: number | null }
    | undefined
  // FabX names read "GC-048 <Chinese title>"; titles use the code, data keeps the full name.
  return { name: t?.name.split(' ')[0] ?? `task ${taskId}`, degenerate: t?.degenerate === 1, cref: t?.cref ?? null }
}

/** Rank a design (by netlist or by claimed cost) among designs that pass the task's FabX vectors. */
function podFinding(db: DatabaseSync, taskId: number, netlistId: string | undefined, cost: number | undefined): Finding | undefined {
  const task = taskRow(db, taskId)
  const all = podDesigns(db, taskId)
  const mine = netlistId ? all.find((d) => d.netlistId === netlistId) : undefined
  if (mine && !mine.passes) {
    return {
      code: 'POD_FAILS_VECTORS',
      severity: 'caution',
      title: `Fails FabX's test vectors for ${task.name}`,
      detail: mine.error ?? `First failing vector: #${mine.failedVector}. It earns no task bonus.`,
      data: { taskId, task: task.name, failedVector: mine.failedVector, error: mine.error },
    }
  }
  if (task.degenerate) {
    return {
      code: 'POD_WEAK_VECTORS',
      severity: 'caution',
      title: `FabX's test vectors for ${task.name} cannot tell real designs from fakes`,
      detail: 'Every vector expects the same output, so a constant circuit passes. Cost rankings for this task mean nothing.',
      data: { taskId, task: task.name },
    }
  }
  const designs = all.filter((d) => d.passes && d.cost !== null)
  const c = mine?.cost ?? cost
  if (c == null || designs.length === 0) return undefined
  const best = Math.min(...designs.map((d) => d.cost!))
  const bestFirst = designs.filter((d) => d.cost === best)[0]! // designs are ordered by first start
  const rank = new Set(designs.map((d) => d.cost!).filter((x) => x < c)).size + 1
  const data = { taskId, task: task.name, designs: designs.length, cost: c, bestCost: best, rank, leader: bestFirst, claimed: !mine }
  if (mine && bestFirst.netlistId === mine.netlistId && c === best) {
    return {
      code: 'POD_LEADER',
      severity: 'info',
      title: `Leading revealed design for ${data.task}`,
      detail: `Lowest cost among revealed designs (C = ${best.toLocaleString('en-US')}), first started at block ${bestFirst.firstStart.toLocaleString('en-US')}. ${SEALED_NOTE}`,
      data,
    }
  }
  if (task.cref !== null && c === task.cref) {
    return {
      code: 'POD_REFERENCE_COST',
      severity: 'info',
      title: `Runs at ${data.task}'s reference cost (C = ${c.toLocaleString('en-US')})`,
      detail: `Matches ${data.task}'s published reference baseline (Cref = ${task.cref.toLocaleString('en-US')}); best revealed cost is C = ${best.toLocaleString('en-US')}.`,
      data: { ...data, cref: task.cref },
    }
  }
  if (c > best) {
    return {
      code: 'POD_NOT_BEST',
      severity: 'info', // mining rank, not provenance: shown as the Mining chip, never moves the provenance level
      title: `Not the best design for ${data.task}: rank ${rank} of ${designs.length}`,
      detail: `Its cost C = ${c.toLocaleString('en-US')}; the best known is ${best.toLocaleString('en-US')}. Only the lowest-cost design earns the task bonus.`,
      data,
    }
  }
  return {
    code: 'POD_TIE_LOST',
    severity: 'info', // mining risk, not provenance: shown as the Mining chip
    title: `Tie-loss risk for ${data.task}: equal-cost design started first`,
    detail: `Circuit #${bestFirst.firstId} by ${short(bestFirst.firstMiner)} reached C = ${best.toLocaleString('en-US')} at block ${bestFirst.firstStart.toLocaleString('en-US')}. Tied designs cannot win the task lead.`,
    data,
  }
}

// ---------------------------------------------------------------- verdicts

const severityRank: Record<Severity, number> = { info: 0, caution: 1, danger: 2 }

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined)
    return `{${entries.sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function finishAtBlock(subject: Subject, findings: Finding[], checkedAtBlock: number): Verdict {
  const worst = Math.max(0, ...findings.map((f) => severityRank[f.severity]))
  const level: Level = worst === 2 ? 'danger' : worst === 1 ? 'caution' : 'clear'
  const signed = { v: 1, subject, level, checkedAtBlock, findings: findings.map((f) => ({ code: f.code, severity: f.severity, data: f.data })) }
  return { subject, level, checkedAtBlock, findings, verdictHash: bytesToHex(keccak_256(new TextEncoder().encode(canonical(signed)))) }
}

function finish(db: DatabaseSync, subject: Subject, findings: Finding[]): Verdict {
  return finishAtBlock(subject, findings, Number(getMeta(db, 'last_sync_block') ?? 0))
}

export function checkCircuit(db: DatabaseSync, processor: string, id: number): Verdict {
  const p = processor.toLowerCase()
  const row = db
    .prepare(
      `SELECT c.netlist_id, ${minterSql('c')} AS owner, c.missing, n.fp_hash, n.fp_kind, n.has_ref FROM circuits c LEFT JOIN netlists n ON n.netlist_id = c.netlist_id
       WHERE c.processor = ? AND c.id = ?`,
    )
    .get(p, id) as { netlist_id: string | null; owner: string | null; missing: string | null; fp_hash: string | null; fp_kind: string | null; has_ref: number } | undefined
  if (!row) throw new NotIndexedError(`circuit ${p}#${id} is not indexed`)
  if (!row.netlist_id) throw new NotIndexedError(`circuit ${p}#${id} does not exist (${row.missing})`)
  const prov = provenanceFindingForCircuit(db, p, id, row.netlist_id)
  const findings: Finding[] = [prov]
  const pod = db.prepare('SELECT task_id FROM pod_circuits WHERE processor = ? AND circuit_id = ?').get(p, id) as { task_id: number } | undefined
  if (pod) {
    if (row.has_ref) {
      findings.push({ code: 'POD_INELIGIBLE_REF', severity: 'caution', title: 'Not eligible for PoD mining', detail: 'FabX rejects circuits that contain REF.', data: {} })
    } else {
      const f = podFinding(db, pod.task_id, row.netlist_id, undefined)
      if (f) findings.push(f)
    }
  } else if (!calmProvenance(prov.code, prov.data.trivial === true)) {
    const twin = twinFinding(db, row.netlist_id, row.fp_hash, row.fp_kind, { idx: processorRow(db, p).idx, id, owner: row.owner })
    if (twin) findings.push(twin)
  }
  findings.push(...processorFindings(db, p))
  return finish(db, { kind: 'circuit', processor: p, id }, findings)
}

export function checkNetlist(db: DatabaseSync, subject: Extract<Subject, { kind: 'netlist' }>): Verdict {
  const netlistId = subject.netlistId.toLowerCase()
  const exact = holdersOf(db, netlistId)
  const findings: Finding[] = []
  let skipPodAndTwins = false
  if (exact.length > 0) {
    const data = summary(exact)
    const totalWallets = data.wallets as number
    const totalProcessors = data.processors as number
    const podCircuits = netlistPodCount(db, netlistId)
    const refTask = referenceTaskForNetlist(db, netlistId)
    const isTemplate = !refTask && isCommonTemplateStats({ wallets: totalWallets, processors: totalProcessors, podCircuits })
    const { top1WalletSharePct, top2WalletSharePct } = holderConcentration(exact)
    const conc = concentrationSuffix(exact.length, totalWallets, top2WalletSharePct)
    if (refTask) {
      skipPodAndTwins = true
      findings.push({
        code: 'REFERENCE_DESIGN',
        severity: 'info',
        title: `Matches ${refTask.code}'s reference design (C = ${refTask.cref.toLocaleString('en-US')})`,
        detail: `Held across ${plural(exact.length, 'circuit')} by ${plural(totalWallets, 'wallet')}${conc}; first public tape-out was ${short(exact[0]!.processor)} #${exact[0]!.id}.`,
        data: { ...data, task: refTask.code, cref: refTask.cref, originProcessor: exact[0]!.processor, originId: exact[0]!.id, top1WalletSharePct, top2WalletSharePct, reference: true },
      })
    } else if (isTemplate) {
      skipPodAndTwins = true
      findings.push({
        code: 'COMMON_TEMPLATE',
        severity: 'info',
        title: `Matches a common template held by ${plural(totalWallets, 'wallet')}`,
        detail: `Shared across ${plural(exact.length, 'circuit')} on ${plural(totalProcessors, 'processor')}${conc}; first public tape-out was ${short(exact[0]!.processor)} #${exact[0]!.id}.`,
        data: { ...data, originProcessor: exact[0]!.processor, originId: exact[0]!.id, top1WalletSharePct, top2WalletSharePct, template: true },
      })
    } else if (isTrivial(gateCountOf(db, netlistId))) {
      const gates = gateCountOf(db, netlistId)!
      findings.push({
        code: 'TRIVIAL_DESIGN',
        severity: 'info',
        title: `Too simple to tell a copy from coincidence (${plural(gates, 'gate')})`,
        detail: `A design this small is often reached independently, so a match with ${short(exact[0]!.processor)} #${exact[0]!.id} is not treated as copying; ${plural(totalWallets, 'wallet')} hold it${conc}.`,
        data: { ...data, originProcessor: exact[0]!.processor, originId: exact[0]!.id, top1WalletSharePct, top2WalletSharePct, trivial: true, gates },
      })
    } else {
      findings.push({
        code: 'ALREADY_TAPED_OUT',
        severity: 'caution',
        title: `Already taped out ${plural(exact.length, 'time')}`,
        detail: `Origin: ${short(exact[0]!.processor)} #${exact[0]!.id}. ${plural(totalWallets, 'wallet')} ${totalWallets === 1 ? 'holds' : 'hold'} this design${conc}. A new tape-out does not inherit the origin's record.`,
        data: { ...data, originProcessor: exact[0]!.processor, originId: exact[0]!.id, top1WalletSharePct, top2WalletSharePct, template: false },
      })
    }
  }
  const fp = subject.fpHash?.toLowerCase()
  if (fp && exact.length === 0) {
    const kind = (db.prepare('SELECT fp_kind FROM netlists WHERE fp_hash = ? LIMIT 1').get(fp) as { fp_kind: string } | undefined)?.fp_kind ?? null
    const twin = twinFinding(db, netlistId, fp, kind)
    if (twin) findings.push(twin)
  }
  // Same behaviour as a design that passes a task's vectors => this netlist solves that task too.
  const podTask = fp && !skipPodAndTwins
    ? (db
        .prepare(
          `SELECT d.task_id FROM netlists n JOIN pod_designs d ON d.netlist_id = n.netlist_id
           WHERE n.fp_hash = ? AND d.passes = 1 LIMIT 1`,
        )
        .get(fp) as { task_id: number } | undefined)
    : undefined
  if (podTask) {
    const f = podFinding(db, podTask.task_id, exact.length > 0 ? netlistId : undefined, subject.cost)
    if (f) findings.push(f)
  }
  if (findings.length === 0) {
    const total = Number((db.prepare('SELECT COUNT(*) AS n FROM circuits WHERE missing IS NULL').get() as { n: number }).n)
    findings.push({
      code: 'NO_MATCH',
      severity: 'info',
      title: 'No public exact or functional match on X Layer yet',
      detail: `Compared with ${plural(total, 'taped-out circuit')}${fp ? '' : ' (exact bytes only; no fingerprint given)'}. ${SEALED_NOTE}`,
      data: { circuits: total },
    })
  }
  return finish(db, { ...subject, netlistId, ...(fp ? { fpHash: fp } : {}) }, findings)
}

export function checkProcessor(db: DatabaseSync, address: string): Verdict {
  const a = address.toLowerCase()
  return finish(db, { kind: 'processor', address: a }, withNameReason(processorFindings(db, a)))
}

export function check(db: DatabaseSync, subject: Subject): Verdict {
  if (subject.kind === 'circuit') return checkCircuit(db, subject.processor, subject.id)
  if (subject.kind === 'processor') return checkProcessor(db, subject.address)
  return checkNetlist(db, subject)
}

// ---------------------------------------------------------------- live fallback

export interface LiveProcessorFacts {
  readonly address: string
  readonly idx: number
  readonly name: string | null
  readonly creator: string | null
  readonly createdBlock: number | null
  readonly circuits: number
}

export interface LiveCircuitFacts {
  readonly processor: LiveProcessorFacts
  readonly id: number
  readonly netlistId: string
  readonly bytes: Uint8Array
  readonly nIn: number
  readonly nOut: number
  readonly nState: number
  readonly gateCount: number
  readonly owner: string | null
  readonly hasRef: boolean
  readonly fpKind: string | null
  readonly fpHash: string | null
}

export interface LiveCheckResult {
  readonly verdict: Verdict
  readonly live: boolean
  readonly processor?: LiveProcessorFacts
  readonly circuit?: LiveCircuitFacts
}

/**
 * Look up a processor in SQLite first (refreshing its live nextId), or scan new ProcessorFactory entries beyond
 * the snapshot up to `maxGap`. Returns undefined if the address is not a TapeOut processor (e.g. an EOA).
 */
export async function resolveFactoryProcessor(
  db: DatabaseSync,
  reader: TapeOutReader,
  target: { address: string } | { idx: number },
  maxGap = 200,
): Promise<LiveProcessorFacts | undefined> {
  const row = (
    'address' in target
      ? db.prepare('SELECT address, idx, name, creator, created_block FROM processors WHERE address = ?').get(target.address.toLowerCase())
      : db.prepare('SELECT address, idx, name, creator, created_block FROM processors WHERE idx = ?').get(target.idx)
  ) as { address: string; idx: number; name: string | null; creator: string | null; created_block: number | null } | undefined

  if (row) {
    const [nextId] = await reader.nextIds([row.address])
    return {
      address: row.address,
      idx: row.idx,
      name: row.name,
      creator: row.creator,
      createdBlock: row.created_block,
      circuits: Math.max(0, (nextId ?? 1) - 1),
    }
  }

  const count = await reader.processorCount()
  const known = Number((db.prepare('SELECT COALESCE(MAX(idx) + 1, 0) AS n FROM processors').get() as { n: number }).n)

  if ('idx' in target) {
    if (target.idx < 0 || target.idx >= count) return undefined
    const [addrRaw] = await reader.processorsAt([target.idx])
    if (!addrRaw) return undefined
    const address = addrRaw.toLowerCase()
    const [[name], [nextId]] = await Promise.all([reader.names([address]), reader.nextIds([address])])
    return { address, idx: target.idx, name: name ?? null, creator: null, createdBlock: null, circuits: Math.max(0, (nextId ?? 1) - 1) }
  }

  const want = target.address.toLowerCase()
  const end = Math.min(count, known + maxGap)
  for (let start = known; start < end; start += 50) {
    const idxs = Array.from({ length: Math.min(50, end - start) }, (_, k) => start + k)
    const addrs = (await reader.processorsAt(idxs)).map((a) => a.toLowerCase())
    const hit = addrs.indexOf(want)
    if (hit !== -1) {
      const idx = idxs[hit]!
      const [[name], [nextId]] = await Promise.all([reader.names([want]), reader.nextIds([want])])
      return { address: want, idx, name: name ?? null, creator: null, createdBlock: null, circuits: Math.max(0, (nextId ?? 1) - 1) }
    }
  }
  return undefined
}

async function fingerprintLive(
  db: DatabaseSync,
  reader: TapeOutReader,
  bytes: Uint8Array,
  nIn: number,
  nOut: number,
): Promise<{ hasRef: boolean; fpKind: string | null; fpHash: string | null }> {
  let hasRef = false
  try {
    const raw = decodeNetlist(bytes, nIn)
    hasRef = raw.some((e) => e.op === 'ref')
    let circuit: Circuit
    if (!hasRef) {
      circuit = linkCircuit(bytes, nIn, nOut)
    } else {
      const q = db.prepare(
        `SELECT n.bytes, n.n_in, n.n_out FROM circuits c JOIN netlists n ON n.netlist_id = c.netlist_id
         WHERE c.processor = ? AND c.id = ?`,
      )
      const source = async (cpu: string, id: bigint): Promise<StoredCircuit | undefined> => {
        const row = q.get(cpu.toLowerCase(), Number(id)) as { bytes: Uint8Array; n_in: number; n_out: number } | undefined
        return row ? { netlist: row.bytes, nIn: row.n_in, nOut: row.n_out } : reader.source(cpu, id)
      }
      const cache: CircuitCache = new Map()
      const targets = new Map<string, Circuit | undefined>()
      for (const e of raw) {
        if (e.op === 'ref') {
          if (targets.size >= 16) throw new IllFormedNetlistError('too many REF targets for live check')
          const key = `${e.cpu}:${e.id}`
          if (!targets.has(key)) targets.set(key, await loadCircuit(source, e.cpu, e.id, cache))
        }
      }
      circuit = linkCircuit(bytes, nIn, nOut, (cpu, id) => targets.get(`${cpu}:${id}`))
    }
    const fp = functionalFingerprint(circuit)
    return { hasRef, fpKind: fp.kind, fpHash: fp.kind === 'too-large' ? null : fp.hash }
  } catch (e) {
    if (e instanceof IllFormedNetlistError) return { hasRef, fpKind: 'ill-formed', fpHash: null }
    throw e
  }
}

/**
 * Check against the SQLite snapshot first, falling back to live X Layer RPC when the subject is newer than
 * `last_sync_block`. Live netlist bytes are evaluated in memory and compared against the full indexed history.
 */
export async function checkLive(db: DatabaseSync, reader: TapeOutReader, subject: Subject): Promise<LiveCheckResult> {
  if (subject.kind === 'netlist') return { verdict: checkNetlist(db, subject), live: false }

  if (subject.kind === 'processor') {
    try {
      return { verdict: checkProcessor(db, subject.address), live: false }
    } catch (e) {
      if (!(e instanceof NotIndexedError)) throw e
    }
    const proc = await resolveFactoryProcessor(db, reader, { address: subject.address })
    if (!proc) throw new NotIndexedError(`processor ${subject.address.toLowerCase()} is not indexed`)
    const pInfo: ProcessorInfo = {
      address: proc.address,
      idx: proc.idx,
      name: proc.name,
      name_norm: proc.name ? normalizeName(proc.name) : null,
      next_id: proc.circuits + 1,
      creator: proc.creator,
    }
    const same = pInfo.name_norm
      ? (db
          .prepare('SELECT address, idx, name, name_norm, next_id, creator FROM processors WHERE name_norm = ? AND address <> ? ORDER BY idx')
          .all(pInfo.name_norm, pInfo.address) as unknown as ProcessorInfo[])
      : []
    const findings = [...nameFindings(pInfo, same), ...lookalikeFindings(db, pInfo)]
    if (proc.circuits === 0) {
      findings.push({ code: 'NO_CIRCUITS', severity: 'info', title: 'No circuits taped out yet', detail: 'Nothing on this processor has been built.', data: {} })
    }
    return { verdict: finishAtBlock({ kind: 'processor', address: proc.address }, withNameReason(findings), reader.block), live: true, processor: proc }
  }

  try {
    return { verdict: checkCircuit(db, subject.processor, subject.id), live: false }
  } catch (e) {
    if (!(e instanceof NotIndexedError)) throw e
  }

  const p = subject.processor.toLowerCase()
  const existing = db.prepare('SELECT missing FROM circuits WHERE processor = ? AND id = ?').get(p, subject.id) as { missing: string | null } | undefined
  if (existing?.missing) throw new NotIndexedError(`circuit ${p}#${subject.id} does not exist (${existing.missing})`)

  const proc = await resolveFactoryProcessor(db, reader, { address: p })
  if (!proc) throw new NotIndexedError(`processor ${p} is not indexed`)

  const [c] = await reader.circuits(proc.address, [subject.id])
  if (!c || 'missing' in c) throw new NotIndexedError(`circuit ${proc.address}#${subject.id} does not exist (${c ? c.missing : 'missing'})`)

  const nid = netlistId(c.netlist, c.nIn, c.nOut)
  const stored = db.prepare('SELECT fp_hash, fp_kind, has_ref FROM netlists WHERE netlist_id = ?').get(nid) as
    | { fp_hash: string | null; fp_kind: string | null; has_ref: number }
    | undefined
  const fp = stored
    ? { hasRef: stored.has_ref === 1, fpKind: stored.fp_kind, fpHash: stored.fp_hash }
    : await fingerprintLive(db, reader, c.netlist, c.nIn, c.nOut)

  const prov = provenanceFindingForCircuit(db, proc.address, subject.id, nid, { idx: proc.idx, owner: c.owner })
  const findings: Finding[] = [prov]

  if (proc.address === POD_PROCESSOR && fp.hasRef) {
    findings.push({ code: 'POD_INELIGIBLE_REF', severity: 'caution', title: 'Not eligible for PoD mining', detail: 'FabX rejects circuits that contain REF.', data: {} })
  } else if (!calmProvenance(prov.code, prov.data.trivial === true)) {
    const twin = twinFinding(db, nid, fp.fpHash, fp.fpKind, { idx: proc.idx, id: subject.id })
    if (twin) findings.push(twin)
  }

  const procCount = Math.max(proc.circuits, subject.id)
  const pInfo: ProcessorInfo = {
    address: proc.address,
    idx: proc.idx,
    name: proc.name,
    name_norm: proc.name ? normalizeName(proc.name) : null,
    next_id: procCount + 1,
    creator: proc.creator,
  }
  const same = pInfo.name_norm
    ? (db
        .prepare('SELECT address, idx, name, name_norm, next_id, creator FROM processors WHERE name_norm = ? AND address <> ? ORDER BY idx')
        .all(pInfo.name_norm, pInfo.address) as unknown as ProcessorInfo[])
    : []
  findings.push(...nameFindings(pInfo, same), ...lookalikeFindings(db, pInfo))

  const liveProc: LiveProcessorFacts = { ...proc, circuits: procCount }
  return {
    verdict: finishAtBlock({ kind: 'circuit', processor: proc.address, id: subject.id }, findings, reader.block),
    live: true,
    processor: liveProc,
    circuit: {
      processor: liveProc,
      id: subject.id,
      netlistId: nid,
      bytes: c.netlist,
      nIn: c.nIn,
      nOut: c.nOut,
      nState: c.nState,
      gateCount: c.gateCount,
      owner: c.owner,
      hasRef: fp.hasRef,
      fpKind: fp.fpKind,
      fpHash: fp.fpHash,
    },
  }
}
