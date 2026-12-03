// TAP-02 netlist decoding and well-formedness (Circuit Netlist Format and Evaluation Semantics).
// Error messages match the TAP-02 reference implementation so fixtures compare exactly.

import { bytesToHex } from './bytes.js'

export const OPCODE = { NAND: 0x00, LATCH: 0x01, REF: 0x02 } as const

export const LIMITS = {
  maxSignals: 1 << 24,
  maxPins: 1 << 16,
  maxState: 1 << 24,
  maxGates: 2 ** 32 - 1,
} as const

/** Bounds for untrusted netlists (TAP-02 §7): checked before anything is evaluated. */
export interface LinkLimits {
  /** Max total NAND + LATCH count including REF sub-circuits. */
  readonly maxGates: number
  /** Max REF nesting depth. */
  readonly maxDepth: number
}

export const DEFAULT_LINK_LIMITS: LinkLimits = { maxGates: 5_000_000, maxDepth: 32 }

export class IllFormedNetlistError extends Error {
  override readonly name = 'IllFormedNetlistError'
}

export interface RawNand {
  readonly op: 'nand'
  readonly a: number
  readonly b: number
  readonly firstOut: number
}
export interface RawLatch {
  readonly op: 'latch'
  readonly d: number
  readonly firstOut: number
}
export interface RawRef {
  readonly op: 'ref'
  /** Lowercase 0x-prefixed 20-byte address. */
  readonly cpu: string
  readonly id: bigint
  readonly ins: readonly number[]
  readonly nOut: number
  readonly firstOut: number
}
export type RawElement = RawNand | RawLatch | RawRef

export interface LinkedLatch extends RawLatch {
  readonly stateBit: number
}
export interface LinkedRef extends RawRef {
  readonly stateBase: number
  readonly target: Circuit
}
export type Element = RawNand | LinkedLatch | LinkedRef

/** A decoded, well-formed circuit with its REF closure resolved. */
export interface Circuit {
  readonly nIn: number
  readonly nOut: number
  readonly nSignals: number
  readonly nState: number
  /** NAND + LATCH count including REF sub-circuits (matches `circuitInfo().gateCount`). */
  readonly gateCount: number
  /** Longest REF chain below this circuit; 0 when it has no REF. */
  readonly refDepth: number
  readonly elements: readonly Element[]
  readonly bytes: Uint8Array
}

/** Returns the linked target circuit for a REF, or undefined when it is not a registered circuit. */
export type RefResolver = (cpu: string, id: bigint) => Circuit | undefined

/** Decode records (TAP-02 §2). Checks only record framing; use `linkCircuit` for well-formedness. */
export function decodeNetlist(data: Uint8Array, nIn: number): RawElement[] {
  let p = 0
  let next = 2 + nIn
  const out: RawElement[] = []
  const need = (k: number): void => {
    if (p + k > data.length) throw new IllFormedNetlistError(`truncated record at byte ${p}`)
  }
  const u24 = (): number => {
    need(3)
    const v = (data[p]! << 16) | (data[p + 1]! << 8) | data[p + 2]!
    p += 3
    return v
  }
  while (p < data.length) {
    const op = data[p]!
    p += 1
    const firstOut = next
    if (op === OPCODE.NAND) {
      const a = u24()
      const b = u24()
      out.push({ op: 'nand', a, b, firstOut })
      next += 1
    } else if (op === OPCODE.LATCH) {
      out.push({ op: 'latch', d: u24(), firstOut })
      next += 1
    } else if (op === OPCODE.REF) {
      need(30)
      const cpu = bytesToHex(data.subarray(p, p + 20))
      let id = 0n
      for (let i = 0; i < 8; i++) id = (id << 8n) | BigInt(data[p + 20 + i]!)
      const nIns = data[p + 28]!
      const nOut = data[p + 29]!
      p += 30
      const ins: number[] = []
      for (let i = 0; i < nIns; i++) ins.push(u24())
      out.push({ op: 'ref', cpu, id, ins, nOut, firstOut })
      next += nOut
    } else {
      throw new IllFormedNetlistError(`unknown opcode 0x${op.toString(16).padStart(2, '0')} at byte ${p - 1}`)
    }
  }
  return out
}

/** Encode records back to bytes (inverse of `decodeNetlist`). */
export function encodeNetlist(elements: readonly RawElement[]): Uint8Array {
  const out: number[] = []
  const u24 = (v: number): void => {
    out.push((v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff)
  }
  for (const e of elements) {
    if (e.op === 'nand') {
      out.push(OPCODE.NAND)
      u24(e.a)
      u24(e.b)
    } else if (e.op === 'latch') {
      out.push(OPCODE.LATCH)
      u24(e.d)
    } else {
      out.push(OPCODE.REF)
      for (let i = 2; i < 42; i += 2) out.push(parseInt(e.cpu.slice(i, i + 2), 16))
      for (let i = 7; i >= 0; i--) out.push(Number((e.id >> BigInt(i * 8)) & 0xffn))
      out.push(e.ins.length, e.nOut)
      e.ins.forEach(u24)
    }
  }
  return Uint8Array.from(out)
}

/**
 * Decode and check well-formedness (TAP-02 §3), resolving REF targets through `resolve`.
 * Throws IllFormedNetlistError with the first failing condition, in record order.
 */
export function linkCircuit(
  data: Uint8Array,
  nIn: number,
  nOut: number,
  resolve?: RefResolver,
  limits: LinkLimits = DEFAULT_LINK_LIMITS,
): Circuit {
  const raw = decodeNetlist(data, nIn)
  const nSignals = 2 + nIn + raw.reduce((s, e) => s + (e.op === 'ref' ? e.nOut : 1), 0)
  if (nSignals > LIMITS.maxSignals) throw new IllFormedNetlistError('more than 2^24 signals')
  if (!(nIn >= 0 && nIn <= LIMITS.maxPins && nOut >= 1 && nOut <= LIMITS.maxPins)) {
    throw new IllFormedNetlistError('nIn/nOut out of range')
  }
  if (nSignals - 2 - nIn < nOut) throw new IllFormedNetlistError('too few signals for outputs')

  let nState = 0
  let gateCount = 0
  let refDepth = 0
  const elements: Element[] = []
  for (const e of raw) {
    const inputs = e.op === 'nand' ? [e.a, e.b] : e.op === 'latch' ? [e.d] : e.ins
    const limit = e.op === 'latch' ? nSignals : e.firstOut
    for (const s of inputs) {
      if (s >= limit) {
        throw new IllFormedNetlistError(`signal ${s} referenced by element at ${e.firstOut} is not available`)
      }
    }
    if (e.op === 'nand') {
      gateCount += 1
      elements.push(e)
    } else if (e.op === 'latch') {
      elements.push({ ...e, stateBit: nState })
      nState += 1
      gateCount += 1
    } else {
      if (!resolve) throw new IllFormedNetlistError('REF without a resolver')
      const target = resolve(e.cpu, e.id)
      if (!target) throw new IllFormedNetlistError('REF target is not a circuit of a registered processor')
      if (target.nIn !== e.ins.length || target.nOut !== e.nOut) {
        throw new IllFormedNetlistError('REF arity does not match the target circuit')
      }
      elements.push({ ...e, stateBase: nState, target })
      nState += target.nState
      gateCount += target.gateCount
      refDepth = Math.max(refDepth, target.refDepth + 1)
    }
    if (nState > LIMITS.maxState || gateCount > LIMITS.maxGates) {
      throw new IllFormedNetlistError('total state or gate count too large')
    }
    if (gateCount > limits.maxGates) throw new IllFormedNetlistError(`gate count exceeds limit ${limits.maxGates}`)
    if (refDepth > limits.maxDepth) throw new IllFormedNetlistError(`REF depth exceeds limit ${limits.maxDepth}`)
  }
  return { nIn, nOut, nSignals, nState, gateCount, refDepth, elements, bytes: data }
}
