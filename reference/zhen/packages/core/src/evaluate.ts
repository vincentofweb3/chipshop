// One beat of evaluation (TAP-02 §4), bit-sliced: every signal is a 32-bit word holding
// 32 independent instances (lanes). The scalar `beat` uses lane 0 only.

import { packBits, readBit } from './bytes.js'
import type { Circuit } from './netlist.js'

export const LANES = 32
const ALL = 0xffffffff

export interface LaneBeat {
  readonly outputs: Uint32Array
  readonly newState: Uint32Array
}

/**
 * Run one beat for 32 lanes at once.
 * @param state  nState words (bit k of word j = state bit j of lane k)
 * @param inputs nIn words (bit k of word i = input i of lane k)
 */
export function beatLanes(c: Circuit, state: Uint32Array, inputs: Uint32Array): LaneBeat {
  if (state.length !== c.nState) throw new RangeError(`state needs ${c.nState} words, got ${state.length}`)
  if (inputs.length !== c.nIn) throw new RangeError(`inputs need ${c.nIn} words, got ${inputs.length}`)
  const s = new Uint32Array(c.nSignals)
  s[1] = ALL
  s.set(inputs, 2)
  const newState = new Uint32Array(c.nState)
  for (const e of c.elements) {
    if (e.op === 'nand') {
      s[e.firstOut] = ~(s[e.a]! & s[e.b]!)
    } else if (e.op === 'latch') {
      s[e.firstOut] = state[e.stateBit]!
    } else {
      const sub = e.target
      const subIns = new Uint32Array(e.ins.length)
      for (let i = 0; i < e.ins.length; i++) subIns[i] = s[e.ins[i]!]!
      const r = beatLanes(sub, state.subarray(e.stateBase, e.stateBase + sub.nState), subIns)
      s.set(r.outputs, e.firstOut)
      newState.set(r.newState, e.stateBase)
    }
  }
  for (const e of c.elements) if (e.op === 'latch') newState[e.stateBit] = s[e.d]!
  return { outputs: s.slice(c.nSignals - c.nOut), newState }
}

export interface Beat {
  readonly outputs: Uint8Array
  readonly newState: Uint8Array
}

const laneWords = (bytes: Uint8Array, n: number): Uint32Array => {
  const w = new Uint32Array(n)
  for (let i = 0; i < n; i++) w[i] = readBit(bytes, i)
  return w
}

/**
 * One beat with packed byte vectors, read leniently and returned in canonical
 * ceil(n / 8) form, exactly like the processor's `step` (or `eval` when nState is 0).
 */
export function beat(c: Circuit, state: Uint8Array, inputs: Uint8Array): Beat {
  const r = beatLanes(c, laneWords(state, c.nState), laneWords(inputs, c.nIn))
  return {
    outputs: packBits(c.nOut, (i) => r.outputs[i]! & 1),
    newState: packBits(c.nState, (i) => r.newState[i]! & 1),
  }
}
