// FabX Proof-of-Design cost of a netlist, as published on fabx.tech/en/pod/formula:
//   A = g + λ·s (λ = 6), d = longest combinational path ending at an output or a register input,
//   C = A · max(d, 1)^β (β = 3). Circuits containing REF are not eligible for PoD.
// Computed from the netlist bytes as stored on chain. FabX may add its own I/O convention,
// so compare C between designs for the same task rather than against FabX's C_ref.

import type { Circuit } from './netlist.js'

export const FABX_LATCH_AREA = 6
export const FABX_DEPTH_EXPONENT = 3

export interface DesignCost {
  readonly nand: number
  readonly latch: number
  readonly area: number
  readonly depth: number
  readonly cost: number
}

/** Cost for REF-free circuits; undefined when the netlist contains REF (not PoD-eligible). */
export function designCost(c: Circuit): DesignCost | undefined {
  if (c.elements.some((e) => e.op === 'ref')) return undefined
  const depthOf = new Uint32Array(c.nSignals) // constants, inputs and latch outputs start paths at 0
  let nand = 0
  let latch = 0
  for (const e of c.elements) {
    if (e.op === 'nand') {
      depthOf[e.firstOut] = 1 + Math.max(depthOf[e.a]!, depthOf[e.b]!)
      nand += 1
    } else if (e.op === 'latch') latch += 1
  }
  let depth = 0
  for (let s = c.nSignals - c.nOut; s < c.nSignals; s++) depth = Math.max(depth, depthOf[s]!)
  for (const e of c.elements) if (e.op === 'latch') depth = Math.max(depth, depthOf[e.d]!)
  const area = nand + FABX_LATCH_AREA * latch
  return { nand, latch, area, depth, cost: area * Math.max(depth, 1) ** FABX_DEPTH_EXPONENT }
}
