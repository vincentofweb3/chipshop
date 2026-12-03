// Run FabX PoD test vectors against a circuit (32 vectors per pass, bit-sliced).
// Layout (from api.fabx.tech /v1/pod/tasks/{id}/vectors): a vector covers `cycles` beats from the
// all-zero state; cycle t uses input bytes [t*inBytes, (t+1)*inBytes) and output bytes likewise,
// each packed as in TAP-02 §5.

import { readBit } from './bytes.js'
import { beatLanes, LANES } from './evaluate.js'
import type { Circuit } from './netlist.js'

export interface TestVector {
  readonly input: Uint8Array
  readonly expected: Uint8Array
}

export class VectorLayoutError extends Error {
  override readonly name = 'VectorLayoutError'
}

/** Index of the first vector the circuit fails, or -1 when it passes them all. */
export function firstFailingVector(c: Circuit, vectors: readonly TestVector[], cycles: number): number {
  const inBytes = Math.ceil(c.nIn / 8)
  const outBytes = Math.ceil(c.nOut / 8)
  for (const v of vectors) {
    if (v.input.length !== inBytes * cycles || v.expected.length !== outBytes * cycles) {
      throw new VectorLayoutError(`vector length does not fit nIn=${c.nIn} nOut=${c.nOut} cycles=${cycles}`)
    }
  }
  for (let base = 0; base < vectors.length; base += LANES) {
    const block = vectors.slice(base, base + LANES)
    let state: Uint32Array = new Uint32Array(c.nState)
    let failed = 0 // bit k set when lane k has failed
    const inputs = new Uint32Array(c.nIn)
    for (let t = 0; t < cycles; t++) {
      inputs.fill(0)
      block.forEach((v, k) => {
        for (let i = 0; i < c.nIn; i++) if (readBit(v.input, t * inBytes * 8 + i)) inputs[i]! |= 1 << k
      })
      const r = beatLanes(c, state, inputs)
      block.forEach((v, k) => {
        for (let j = 0; j < c.nOut; j++) {
          if (((r.outputs[j]! >>> k) & 1) !== readBit(v.expected, t * outBytes * 8 + j)) failed |= 1 << k
        }
      })
      state = r.newState
    }
    if (failed !== 0) return base + (31 - Math.clz32(failed & -failed))
  }
  return -1
}
