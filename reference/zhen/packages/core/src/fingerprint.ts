// Fingerprints used by Zhen verdicts.
// - netlistId: identity of the exact bytes plus pin counts; reproducible in Solidity.
// - functionalFingerprint: identity of behaviour, so a rewired copy matches its original.

import { keccak_256 } from '@noble/hashes/sha3.js'
import { bytesToHex } from './bytes.js'
import { beatLanes, LANES } from './evaluate.js'
import type { Circuit } from './netlist.js'

/** keccak256(abi.encodePacked(uint32 nIn, uint32 nOut, bytes netlist)). */
export function netlistId(netlist: Uint8Array, nIn: number, nOut: number): string {
  const buf = new Uint8Array(8 + netlist.length)
  const view = new DataView(buf.buffer)
  view.setUint32(0, nIn)
  view.setUint32(4, nOut)
  buf.set(netlist, 8)
  return bytesToHex(keccak_256(buf))
}

export interface FingerprintOptions {
  /** Combinational circuits up to this many inputs get a full truth table. */
  readonly maxExhaustiveInputs: number
  /** Work cap, in 32-lane beats times gate count. */
  readonly maxWork: number
  /** Sampled mode: independent 32-lane blocks, each run from the all-zero state. */
  readonly sampleBlocks: number
  /** Sampled mode: beats per block. */
  readonly sampleCycles: number
}

export const DEFAULT_FINGERPRINT_OPTIONS: FingerprintOptions = {
  maxExhaustiveInputs: 20,
  maxWork: 400_000_000,
  sampleBlocks: 8,
  sampleCycles: 64,
}

export type FunctionalFingerprint =
  /** Equal hashes mean the circuits compute the same function (combinational, full truth table). */
  | { readonly kind: 'exhaustive'; readonly hash: string; readonly vectors: number }
  /** Equal hashes mean identical behaviour on a fixed pseudo-random test set: strong evidence, not proof. */
  | { readonly kind: 'sampled'; readonly hash: string; readonly vectors: number }
  /** The circuit is too large to fingerprint within `maxWork`. */
  | { readonly kind: 'too-large'; readonly gateCount: number }

const ALL = 0xffffffff
// Lane k of block b evaluates row 32b + k; for input i < 5 the bit pattern across lanes is fixed.
const LOW_INPUT_PATTERNS = [0xaaaaaaaa, 0xcccccccc, 0xf0f0f0f0, 0xff00ff00, 0xffff0000] as const
const SAMPLE_SEED = 0x5a484e31 // "ZHN1"
const FORMAT = 'zhen-fp/1'

const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s)

const wordsLE = (words: Uint32Array, mask: number): Uint8Array => {
  const out = new Uint8Array(words.length * 4)
  const view = new DataView(out.buffer)
  for (let i = 0; i < words.length; i++) view.setUint32(i * 4, (words[i]! & mask) >>> 0, true)
  return out
}

function exhaustive(c: Circuit): FunctionalFingerprint {
  const rows = 2 ** c.nIn
  const blocks = Math.ceil(rows / LANES)
  const mask = rows >= LANES ? ALL : (1 << rows) - 1
  const h = keccak_256.create()
  h.update(utf8(`${FORMAT}:tt:${c.nIn}:${c.nOut}`))
  const inputs = new Uint32Array(c.nIn)
  const noState = new Uint32Array(0)
  for (let b = 0; b < blocks; b++) {
    for (let i = 0; i < c.nIn; i++) inputs[i] = i < 5 ? LOW_INPUT_PATTERNS[i]! : (b >> (i - 5)) & 1 ? ALL : 0
    h.update(wordsLE(beatLanes(c, noState, inputs).outputs, mask))
  }
  return { kind: 'exhaustive', hash: bytesToHex(h.digest()), vectors: rows }
}

function sampled(c: Circuit, o: FingerprintOptions): FunctionalFingerprint {
  let x = SAMPLE_SEED
  const rand = (): number => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return x >>> 0
  }
  const h = keccak_256.create()
  h.update(utf8(`${FORMAT}:seq:${c.nIn}:${c.nOut}:${o.sampleBlocks}:${o.sampleCycles}`))
  const inputs = new Uint32Array(c.nIn)
  for (let b = 0; b < o.sampleBlocks; b++) {
    let state: Uint32Array = new Uint32Array(c.nState)
    for (let t = 0; t < o.sampleCycles; t++) {
      for (let i = 0; i < c.nIn; i++) inputs[i] = rand()
      const r = beatLanes(c, state, inputs)
      h.update(wordsLE(r.outputs, ALL))
      state = r.newState
    }
  }
  return { kind: 'sampled', hash: bytesToHex(h.digest()), vectors: o.sampleBlocks * LANES * o.sampleCycles }
}

/** Behavioural fingerprint. Exhaustive when the circuit is combinational and small enough, else sampled. */
export function functionalFingerprint(
  c: Circuit,
  options: Partial<FingerprintOptions> = {},
): FunctionalFingerprint {
  const o = { ...DEFAULT_FINGERPRINT_OPTIONS, ...options }
  const gates = Math.max(1, c.gateCount)
  if (c.nState === 0 && c.nIn <= o.maxExhaustiveInputs) {
    const work = Math.ceil(2 ** c.nIn / LANES) * gates
    if (work <= o.maxWork) return exhaustive(c)
  }
  if (o.sampleBlocks * o.sampleCycles * gates > o.maxWork) return { kind: 'too-large', gateCount: c.gateCount }
  return sampled(c, o)
}
