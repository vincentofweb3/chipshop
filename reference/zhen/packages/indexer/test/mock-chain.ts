// In-memory X Layer stand-in that speaks just enough JSON-RPC for the indexer, with history:
// every read honours the block tag, so binary searches over past state work like on the real node.

import { bytesToHex } from '@zhen/core'
import { PROCESSOR_FACTORY, SEL, TOPIC_TAPED_OUT, TOPIC_TRANSFER } from '../src/tapeout.js'

export interface MockCircuit {
  netlist: string
  nIn: number
  nOut: number
  nState?: number
  gateCount: number
  owner: string
  tapedAt: number
}
export interface MockProcessor {
  address: string
  name: string
  createdAt: number
  circuits: MockCircuit[]
  /** Wallet that sent the factory transaction creating this processor. */
  creator?: string
}
const DEFAULT_CREATOR = '0x00000000000000000000000000000000000000c0'

const w = (n: bigint | number): string => BigInt(n).toString(16).padStart(64, '0')
const addrWord = (a: string): string => a.slice(2).toLowerCase().padStart(64, '0')
const dyn = (bytes: Uint8Array): string =>
  w(32) + w(bytes.length) + bytesToHex(bytes).slice(2).padEnd(Math.ceil(bytes.length / 32) * 64, '0')
const fromHex = (h: string): Uint8Array => Uint8Array.from(h.slice(2).match(/../g) ?? [], (x) => parseInt(x, 16))
const REVERT = { code: 3, message: 'execution reverted: no circuit' }
export const txHash = (p: number, id: number): string => `0x${w(p * 1_000_000 + id)}`

export class MockChain {
  requests = 0
  /** Fail every n-th HTTP request with a rate-limit error (0 = never). */
  failEvery = 0
  fabx: { taskbank: unknown; miners: unknown; vectors?: Record<number, { index: number; input: string; expectedOut: string }[]> } | undefined

  constructor(
    public head: number,
    public processors: MockProcessor[],
  ) {}

  private circuitsAt(p: MockProcessor, block: number): MockCircuit[] {
    return p.circuits.filter((c) => c.tapedAt <= block)
  }

  private handle(method: string, params: unknown[]): { result?: unknown; error?: { code: number; message: string } } {
    const blockOf = (tag: unknown): number => (tag === 'latest' || tag === undefined ? this.head : Number(BigInt(tag as string)))
    if (method === 'eth_blockNumber') return { result: `0x${this.head.toString(16)}` }
    if (method === 'eth_getBlockByNumber') return { result: { timestamp: `0x${(1_700_000_000 + blockOf(params[0])).toString(16)}` } }
    if (method === 'eth_getCode') {
      const p = this.processors.find((x) => x.address === (params[0] as string).toLowerCase())
      return { result: p && p.createdAt <= blockOf(params[1]) ? '0x6080' : '0x' }
    }
    if (method === 'eth_getTransactionByHash') {
      const m = /^0xcreate(\d+)$/.exec(params[0] as string)
      const p = m ? this.processors[Number(m[1])] : undefined
      return { result: p ? { from: p.creator ?? DEFAULT_CREATOR } : null }
    }
    if (method === 'eth_getLogs') {
      const f = params[0] as { address?: string; fromBlock: string; toBlock: string }
      const from = Number(BigInt(f.fromBlock))
      const to = Number(BigInt(f.toBlock))
      if (to - from > 99) return { error: { code: -32602, message: 'block range greater than 100 max' } }
      if (!f.address) {
        // Factory creation events in range; topics[1] carries the new processor.
        const created = this.processors.flatMap((p, i) =>
          p.createdAt >= from && p.createdAt <= to
            ? [{ address: PROCESSOR_FACTORY, topics: [`0x${w(1)}`, `0x${addrWord(p.address)}`], transactionHash: `0xcreate${i}` }]
            : [],
        )
        return { result: created }
      }
      const addr = f.address.toLowerCase()
      const pi = this.processors.findIndex((x) => x.address === addr)
      const p = this.processors[pi]
      const logs = (p?.circuits ?? []).flatMap((c, i) =>
        c.tapedAt >= from && c.tapedAt <= to
          ? [
              { topics: [TOPIC_TRANSFER, `0x${w(0)}`, `0x${addrWord(c.owner)}`, `0x${w(i + 1)}`], transactionHash: txHash(pi, i + 1) },
              { topics: [TOPIC_TAPED_OUT, `0x${w(i + 1)}`], transactionHash: txHash(pi, i + 1) },
            ]
          : [],
      )
      return { result: logs }
    }
    if (method !== 'eth_call') return { error: { code: -32601, message: `method ${method} not found` } }
    const { to, data } = params[0] as { to: string; data: string }
    const block = blockOf(params[1])
    const sel = data.slice(0, 10)
    const arg = data.length > 10 ? Number(BigInt(`0x${data.slice(10, 74)}`)) : 0
    if (to.toLowerCase() === PROCESSOR_FACTORY) {
      const live = this.processors.filter((p) => p.createdAt <= block)
      if (sel === SEL.cpuCount) return { result: `0x${w(live.length)}` }
      if (sel === SEL.cpuAt) return live[arg] ? { result: `0x${addrWord(live[arg]!.address)}` } : { error: { code: 3, message: 'execution reverted' } }
    }
    const p = this.processors.find((x) => x.address === to.toLowerCase())
    if (!p || p.createdAt > block) return { result: '0x' }
    const taped = this.circuitsAt(p, block)
    if (sel === SEL.name) return { result: `0x${dyn(new TextEncoder().encode(p.name))}` }
    // As on X Layer: nextId() is the last id minted (ids run 1..nextId), not the next free one.
    if (sel === SEL.nextId) return { result: `0x${w(taped.length)}` }
    const c = taped[arg - 1]
    if (!c) return { error: REVERT }
    if (sel === SEL.circuitInfo) return { result: `0x${w(c.nIn)}${w(c.nOut)}${w(c.nState ?? 0)}${w(c.gateCount)}` }
    if (sel === SEL.netlist) return { result: `0x${dyn(fromHex(c.netlist))}` }
    if (sel === SEL.ownerOf) return { result: `0x${addrWord(c.owner)}` }
    return { error: { code: 3, message: 'execution reverted' } }
  }

  fetch: typeof fetch = async (input, init) => {
    const url = String(input)
    if (url.startsWith('https://api.fabx.tech')) {
      if (!this.fabx) return new Response('not found', { status: 404 })
      const vec = /\/tasks\/(\d+)\/vectors/.exec(url)
      if (vec) return Response.json({ vectors: this.fabx.vectors?.[Number(vec[1])] ?? [] })
      return Response.json(url.includes('/taskbank') ? this.fabx.taskbank : this.fabx.miners)
    }
    this.requests++
    if (this.failEvery && this.requests % this.failEvery === 0) {
      return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32005, message: 'rate limit exceeded' } })
    }
    const body = JSON.parse(String(init?.body)) as { id: number; method: string; params: unknown[] } | { id: number; method: string; params: unknown[] }[]
    const one = (r: { id: number; method: string; params: unknown[] }): object => ({ jsonrpc: '2.0', id: r.id, ...this.handle(r.method, r.params) })
    return Response.json(Array.isArray(body) ? body.map(one) : one(body))
  }
}
