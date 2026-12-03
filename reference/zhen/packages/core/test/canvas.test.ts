import { describe, expect, it } from 'vitest'
import { beat, compileCanvas, designCost, linkCircuit } from '../src/index.js'

const SAMPLE_CANVAS = {
  format: 'tapeout-canvas',
  v: 1,
  nodes: [
    { id: 'a', type: 'input', data: { index: 0 } },
    { id: 'b', type: 'input', data: { index: 1 } },
    { id: 'g1', type: 'nand', data: {} },
    { id: 'g2', type: 'nand', data: {} },
    { id: 'g3', type: 'nand', data: {} },
    { id: 'o0', type: 'output', data: { index: 0 } },
    { id: 'o1', type: 'output', data: { index: 1 } },
  ],
  edges: [
    { source: 'a', target: 'g1', targetHandle: 'a' },
    { source: 'b', target: 'g1', targetHandle: 'b' },
    { source: 'g1', target: 'g2', targetHandle: 'a' },
    { source: 'a', target: 'g2', targetHandle: 'b' },
    { source: 'g1', target: 'g3', targetHandle: 'a' },
    { source: 'b', target: 'g3', targetHandle: 'b' },
    { source: 'g2', target: 'o0', targetHandle: 'in' },
    { source: 'g3', target: 'o1', targetHandle: 'in' },
  ],
}

describe('compileCanvas', () => {
  it('compiles a leaf-output canvas with zero extra gates and correct truth table', () => {
    const compiled = compileCanvas(SAMPLE_CANVAS)
    expect(compiled.nIn).toBe(2)
    expect(compiled.nOut).toBe(2)
    const c = linkCircuit(compiled.netlist, compiled.nIn, compiled.nOut)
    expect(c.gateCount).toBe(3)
    expect(designCost(c)).toEqual({ nand: 3, latch: 0, area: 3, depth: 2, cost: 24 })
    // For (a, b): g1 = ~(a&b), o0 = ~(g1&a) = ~a | b, o1 = ~(g1&b) = a | ~b
    const empty = new Uint8Array(0)
    expect(beat(c, empty, Uint8Array.of(0b00)).outputs[0]).toBe(0b11)
    expect(beat(c, empty, Uint8Array.of(0b01)).outputs[0]).toBe(0b10)
    expect(beat(c, empty, Uint8Array.of(0b10)).outputs[0]).toBe(0b01)
    expect(beat(c, empty, Uint8Array.of(0b11)).outputs[0]).toBe(0b11)
  })

  it('buffers shared or input-wired outputs cleanly and rejects cycles', () => {
    const shared = compileCanvas({
      format: 'tapeout-canvas',
      v: 1,
      nodes: [
        { id: 'a', type: 'input', data: { index: 0 } },
        { id: 'o0', type: 'output', data: { index: 0 } },
        { id: 'o1', type: 'output', data: { index: 1 } },
      ],
      edges: [
        { source: 'a', target: 'o0' },
        { source: 'a', target: 'o1' },
      ],
    })
    const c = linkCircuit(shared.netlist, shared.nIn, shared.nOut)
    expect(beat(c, new Uint8Array(0), Uint8Array.of(0)).outputs[0]).toBe(0b00)
    expect(beat(c, new Uint8Array(0), Uint8Array.of(1)).outputs[0]).toBe(0b11)

    expect(() =>
      compileCanvas({
        format: 'tapeout-canvas',
        v: 1,
        nodes: [
          { id: 'g1', type: 'nand' },
          { id: 'g2', type: 'nand' },
          { id: 'o0', type: 'output', data: { index: 0 } },
        ],
        edges: [
          { source: 'g1', target: 'g2', targetHandle: 'a' },
          { source: 'g2', target: 'g1', targetHandle: 'a' },
          { source: 'g2', target: 'o0' },
        ],
      }),
    ).toThrow('combinational cycle')
  })
})
