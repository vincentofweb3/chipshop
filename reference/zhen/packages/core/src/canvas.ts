// Compiles a tapeout.net browser canvas export (format: "tapeout-canvas") into TAP-02 netlist bytes.
// Runs in the browser so raw designs can be hashed and fingerprinted locally without leaving the client.

import { IllFormedNetlistError, encodeNetlist } from './netlist.js'
import type { RawElement } from './netlist.js'

interface CanvasNode {
  id: string
  type: string
  data?: { index?: number; value?: number }
}

interface CanvasEdge {
  source: string
  target: string
  targetHandle?: string
}

export interface CompiledCanvas {
  readonly netlist: Uint8Array
  readonly nIn: number
  readonly nOut: number
}

/** Compile a TapeOut canvas JSON object into TAP-02 bytes plus pin counts. */
export function compileCanvas(raw: unknown): CompiledCanvas {
  if (!raw || typeof raw !== 'object') throw new IllFormedNetlistError('canvas must be a JSON object')
  const obj = raw as { format?: unknown; nodes?: unknown; edges?: unknown }
  if (obj.format !== 'tapeout-canvas') throw new IllFormedNetlistError('not a tapeout-canvas export')
  if (!Array.isArray(obj.nodes) || !Array.isArray(obj.edges)) throw new IllFormedNetlistError('canvas is missing nodes or edges')

  const nodes = obj.nodes as CanvasNode[]
  const edges = obj.edges as CanvasEdge[]
  const byId = new Map<string, CanvasNode>()
  for (const n of nodes) {
    if (!n || typeof n.id !== 'string' || typeof n.type !== 'string') throw new IllFormedNetlistError('invalid canvas node')
    byId.set(n.id, n)
  }

  const inputs = nodes.filter((n) => n.type === 'input').sort((a, b) => (a.data?.index ?? 0) - (b.data?.index ?? 0))
  const outputs = nodes.filter((n) => n.type === 'output').sort((a, b) => (a.data?.index ?? 0) - (b.data?.index ?? 0))
  const latches = nodes.filter((n) => n.type === 'latch')
  const nands = nodes.filter((n) => n.type === 'nand')
  if (outputs.length === 0) throw new IllFormedNetlistError('canvas has no output pins')

  const incoming = new Map<string, CanvasEdge[]>()
  for (const e of edges) {
    if (!e || typeof e.source !== 'string' || typeof e.target !== 'string') continue
    const list = incoming.get(e.target) ?? []
    list.push(e)
    incoming.set(e.target, list)
  }

  const signalOf = new Map<string, number>()
  inputs.forEach((n, i) => signalOf.set(n.id, 2 + i))
  for (const n of nodes) {
    if (n.type === 'const0') signalOf.set(n.id, 0)
    else if (n.type === 'const1') signalOf.set(n.id, 1)
    else if (n.type === 'constant') signalOf.set(n.id, n.data?.value ? 1 : 0)
  }

  const outSources = outputs.map((o) => incoming.get(o.id)?.[0]?.source)
  const nandIds = new Set(nands.map((n) => n.id))
  const usedByNand = new Set<string>()
  for (const n of nands) {
    for (const e of incoming.get(n.id) ?? []) if (nandIds.has(e.source)) usedByNand.add(e.source)
  }

  // If every output comes from a distinct leaf NAND, place those NANDs last in output order (zero buffer gates).
  const leafOutputs =
    outSources.every((s): s is string => typeof s === 'string' && nandIds.has(s) && !usedByNand.has(s)) &&
    new Set(outSources).size === outSources.length
  const heldLast = new Set(leafOutputs ? (outSources as string[]) : [])

  const elements: RawElement[] = []
  let nextSig = 2 + inputs.length

  // Latches first so combinational NANDs can read any latch output and latch.d can read any final signal.
  const latchIdx = new Map<string, number>()
  for (const l of latches) {
    signalOf.set(l.id, nextSig)
    latchIdx.set(l.id, elements.length)
    elements.push({ op: 'latch', d: 0, firstOut: nextSig })
    nextSig += 1
  }

  // Topological sort of NAND gates.
  const indeg = new Map<string, number>()
  const children = new Map<string, string[]>()
  for (const n of nands) indeg.set(n.id, 0)
  for (const n of nands) {
    for (const e of incoming.get(n.id) ?? []) {
      if (!nandIds.has(e.source)) continue
      indeg.set(n.id, (indeg.get(n.id) ?? 0) + 1)
      const ch = children.get(e.source) ?? []
      ch.push(n.id)
      children.set(e.source, ch)
    }
  }
  const queue = nands.filter((n) => (indeg.get(n.id) ?? 0) === 0 && !heldLast.has(n.id)).map((n) => n.id)
  const ordered: string[] = []
  while (queue.length > 0) {
    const id = queue.shift()!
    ordered.push(id)
    for (const c of children.get(id) ?? []) {
      const rem = (indeg.get(c) ?? 0) - 1
      indeg.set(c, rem)
      if (rem === 0 && !heldLast.has(c)) queue.push(c)
    }
  }
  if (leafOutputs) {
    for (const id of outSources as string[]) {
      if ((indeg.get(id) ?? 0) !== 0) throw new IllFormedNetlistError('combinational cycle in canvas')
      ordered.push(id)
    }
  }
  if (ordered.length !== nands.length) throw new IllFormedNetlistError('combinational cycle in canvas')

  const pin = (source: string | undefined): number => (source !== undefined ? (signalOf.get(source) ?? 0) : 0)
  for (const id of ordered) {
    const ins = incoming.get(id) ?? []
    const aEdge = ins.find((e) => e.targetHandle === 'a') ?? ins[0]
    const bEdge = ins.find((e) => e.targetHandle === 'b' && e !== aEdge) ?? ins.find((e) => e !== aEdge)
    elements.push({ op: 'nand', a: pin(aEdge?.source), b: pin(bEdge?.source), firstOut: nextSig })
    signalOf.set(id, nextSig)
    nextSig += 1
  }

  // Patch latch D inputs now that all gate signals exist.
  for (const l of latches) {
    const dSrc = incoming.get(l.id)?.[0]?.source
    const idx = latchIdx.get(l.id)!
    const cur = elements[idx]!
    elements[idx] = { op: 'latch', d: pin(dSrc), firstOut: cur.firstOut }
  }

  // Non-leaf or shared outputs: invert all first, then re-invert last so the final nOut signals match output order.
  if (!leafOutputs) {
    const inverted: number[] = []
    for (const src of outSources) {
      const s = pin(src)
      elements.push({ op: 'nand', a: s, b: s, firstOut: nextSig })
      inverted.push(nextSig)
      nextSig += 1
    }
    for (const inv of inverted) {
      elements.push({ op: 'nand', a: inv, b: inv, firstOut: nextSig })
      nextSig += 1
    }
  }

  return { netlist: encodeNetlist(elements), nIn: inputs.length, nOut: outputs.length }
}
