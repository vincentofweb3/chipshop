// Merkle anchoring of the Zhen index (scheme "zhen-merkle-v2"; v1 hashed code, severity and data only and still verifies). Pure functions, no I/O: the same code runs in the
// indexer (building the tree), the web app and browser (verifying a proof) and the standalone verify script.
//
//   subjectId   circuit: keccak256(abi.encode(uint8 1, address processor, uint256 id))   (= ZhenRegistry.circuitSubject)
//               processor: the address left-padded to 32 bytes                            (= ZhenRegistry processor subject)
//   verdictHash keccak256 of the canonical JSON of the PUBLIC verdict (hidden findings removed, level recomputed).
//               v2 covers each finding's code, severity, title, detail and data, so an edited title or detail fails the proof.
//   leaf        keccak256(0x00 || subjectId || verdictHash)
//   node        keccak256(0x01 || min(a, b) || max(a, b))    sorted pair, so a proof is just the sibling hashes
//   tree        leaves sorted by subjectId; an odd node at the end of a level moves up unchanged

import { keccak_256 } from '@noble/hashes/sha3.js'
import { bytesToHex, hexToBytes } from './bytes.js'

export const ANCHOR_SCHEME = 'zhen-merkle-v2'
/** The first scheme: titles and details were not hashed. Proofs saved from a v1 snapshot still verify with it. */
export const LEGACY_SCHEME = 'zhen-merkle-v1'

export type AnchorSubject =
  | { readonly kind: 'circuit'; readonly processor: string; readonly id: number }
  | { readonly kind: 'processor'; readonly address: string }

/** The fields of a verdict that the public hash covers (v1 ignores title and detail; v2 hashes them). */
export interface AnchorVerdict {
  readonly subject: AnchorSubject | { readonly kind: 'netlist' }
  readonly level: string
  readonly checkedAtBlock: number
  readonly findings: readonly {
    readonly code: string
    readonly severity: string
    readonly title?: string
    readonly detail?: string
    readonly data: unknown
  }[]
}

const enc = new TextEncoder()
const hex = bytesToHex

/** Canonical JSON: keys sorted, undefined dropped. Must match the indexer's verdict hashing. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined)
    return `{${entries.sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

/** keccak256 of the canonical public verdict. Same shape the engine signs, computed over what the public sees. */
export function publicVerdictHash(v: AnchorVerdict, scheme: string = ANCHOR_SCHEME): string {
  const legacy = scheme === LEGACY_SCHEME
  const signed = {
    v: legacy ? 1 : 2,
    subject: v.subject,
    level: v.level,
    checkedAtBlock: v.checkedAtBlock,
    findings: v.findings.map((f) =>
      legacy ? { code: f.code, severity: f.severity, data: f.data } : { code: f.code, severity: f.severity, title: f.title ?? '', detail: f.detail ?? '', data: f.data },
    ),
  }
  return hex(keccak_256(enc.encode(canonicalJson(signed))))
}

function word(value: bigint): Uint8Array {
  const out = new Uint8Array(32)
  let x = value
  for (let i = 31; i >= 0 && x > 0n; i--, x >>= 8n) out[i] = Number(x & 0xffn)
  return out
}

function addressWord(address: string): Uint8Array {
  const raw = hexToBytes(address)
  if (raw.length !== 20) throw new Error(`not an address: ${address}`)
  const out = new Uint8Array(32)
  out.set(raw, 12)
  return out
}

/** The 32-byte id of a subject: the same ids ZhenRegistry uses for badges. Netlists are not anchored. */
export function subjectId(subject: AnchorSubject): string {
  if (subject.kind === 'processor') return hex(addressWord(subject.address))
  const buf = new Uint8Array(96)
  buf.set(word(1n), 0)
  buf.set(addressWord(subject.processor), 32)
  buf.set(word(BigInt(subject.id)), 64)
  return hex(keccak_256(buf))
}

function cat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

export function leafHash(subjectIdHex: string, verdictHashHex: string): string {
  return hex(keccak_256(cat(new Uint8Array([0]), hexToBytes(subjectIdHex), hexToBytes(verdictHashHex))))
}

export function pairHash(a: string, b: string): string {
  const [lo, hi] = a.toLowerCase() < b.toLowerCase() ? [a, b] : [b, a]
  return hex(keccak_256(cat(new Uint8Array([1]), hexToBytes(lo), hexToBytes(hi))))
}

/** All levels of the tree, leaves first, root last. `leaves` must already be in subjectId order. */
export function buildLevels(leaves: readonly string[]): string[][] {
  if (leaves.length === 0) throw new Error('cannot build a Merkle tree with no leaves')
  const levels: string[][] = [[...leaves]]
  while (levels[levels.length - 1]!.length > 1) {
    const prev = levels[levels.length - 1]!
    const next: string[] = []
    for (let i = 0; i < prev.length; i += 2) next.push(i + 1 < prev.length ? pairHash(prev[i]!, prev[i + 1]!) : prev[i]!)
    levels.push(next)
  }
  return levels
}

export function rootOf(levels: readonly (readonly string[])[]): string {
  return levels[levels.length - 1]![0]!
}

/** Sibling hashes from leaf `index` up to the root. */
export function proofAt(levels: readonly (readonly string[])[], index: number): string[] {
  const proof: string[] = []
  let i = index
  for (let l = 0; l < levels.length - 1; l++) {
    const sibling = levels[l]![i ^ 1]
    if (sibling !== undefined) proof.push(sibling)
    i >>= 1
  }
  return proof
}

/** Fold `leaf` with its proof and compare with `root`. */
export function verifyProof(leaf: string, proof: readonly string[], root: string): boolean {
  let h = leaf
  for (const s of proof) h = pairHash(h, s)
  return h.toLowerCase() === root.toLowerCase()
}

/** Everything a verifier needs to recompute a verdict's leaf and check it against a root. */
export interface InclusionProof {
  readonly scheme: string
  readonly snapshotBlock: number
  readonly root: string
  readonly subjectId: string
  readonly verdictHash: string
  readonly leaf: string
  readonly proof: readonly string[]
}

/** The exact fields the public hash covers, copied from a full verdict (v2 includes each finding's title and detail). */
export function toAnchorVerdict(v: AnchorVerdict): AnchorVerdict {
  return {
    subject: v.subject,
    level: v.level,
    checkedAtBlock: v.checkedAtBlock,
    findings: v.findings.map((f) => ({ code: f.code, severity: f.severity, title: f.title ?? '', detail: f.detail ?? '', data: f.data })),
  }
}

/** Recompute the leaf from a verdict and check its proof. Trusts nothing in `p` except the root it is compared to. */
export function verifyVerdict(v: AnchorVerdict, p: Pick<InclusionProof, 'proof' | 'root'> & { readonly scheme?: string }): { ok: boolean; leaf: string } {
  if (v.subject.kind === 'netlist') return { ok: false, leaf: '' }
  const leaf = leafHash(subjectId(v.subject), publicVerdictHash(v, p.scheme))
  return { ok: verifyProof(leaf, p.proof, p.root), leaf }
}
