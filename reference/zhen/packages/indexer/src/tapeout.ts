// Read-only access to TapeOut contracts on X Layer, pinned to one block so a sync is a consistent snapshot.

import type { StoredCircuit } from '@zhen/core'
import { decodeAddress, decodeBytes, decodeString, decodeUint, encodeCall } from './abi.js'
import { RevertError } from './rpc.js'
import type { JsonRpc, RpcCall, RpcResult } from './rpc.js'

export const XLAYER_CHAIN_ID = 196
/** TapeOut processor factory on X Layer (TapeKit README; same address on Base). */
export const PROCESSOR_FACTORY = '0x1f09daefa827f02cbb40967cc91b259763760761'
/** FabX Proof-of-Design processor ("FAB-Genisis") and mining contract on X Layer. */
export const POD_PROCESSOR = '0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6'
export const POD_MINING = '0x4f6a2312d80753bdafd35ddb1bf4bb14c43f8265'

/** keccak256 selectors (TAP-02 §6, TapeKit kernel/src/selectors.js, ERC-721). */
export const SEL = {
  cpuCount: '0xa94da8a7',
  cpuAt: '0x4bc7cbbd',
  name: '0x06fdde03',
  nextId: '0x61b8ce8c',
  circuitInfo: '0x084d60f1',
  netlist: '0x3fc4be56',
  ownerOf: '0x6352211e',
} as const

/** topic0 of the processor's tape-out event; topics[1] is the circuit id. Seen live on X Layer. */
export const TOPIC_TAPED_OUT = '0xc11215e417669c143c8a07aeb778034c0a0a85ebdf305d64a629b19a7a9ce031'
/** ERC-721 Transfer(address,address,uint256). */
export const TOPIC_TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'

export interface CircuitRead {
  readonly id: number
  readonly nIn: number
  readonly nOut: number
  readonly nState: number
  readonly gateCount: number
  readonly netlist: Uint8Array
  /** Current holder, or null if ownerOf reverted (e.g. burned). */
  readonly owner: string | null
}

export type CircuitReadResult = CircuitRead | { readonly id: number; readonly missing: string }

const unwrap = (r: RpcResult): string => {
  if (!r.ok) throw r.error
  return r.result as string
}

export class TapeOutReader {
  private readonly tag: string

  constructor(
    readonly rpc: JsonRpc,
    readonly block: number,
  ) {
    this.tag = `0x${block.toString(16)}`
  }

  private ethCall = (to: string, data: string): RpcCall => ({ method: 'eth_call', params: [{ to, data }, this.tag] })

  async processorCount(): Promise<number> {
    return Number(decodeUint(await this.rpc.call('eth_call', this.ethCall(PROCESSOR_FACTORY, SEL.cpuCount).params)))
  }

  async processorsAt(indexes: readonly number[]): Promise<string[]> {
    const res = await this.rpc.batch(indexes.map((i) => this.ethCall(PROCESSOR_FACTORY, encodeCall(SEL.cpuAt, i))))
    return res.map((r) => decodeAddress(unwrap(r)))
  }

  /** name() per processor; null when the call reverts or returns garbage. */
  async names(processors: readonly string[]): Promise<(string | null)[]> {
    const res = await this.rpc.batch(processors.map((p) => this.ethCall(p, SEL.name)))
    return res.map((r) => {
      if (!r.ok) {
        if (r.error instanceof RevertError) return null
        throw r.error
      }
      try {
        return decodeString(r.result as string)
      } catch {
        return null
      }
    })
  }

  /**
   * One past the last circuit id of each processor (ids run 1..n-1). The contract's nextId() returns the last id
   * minted, not the next free one, so this adds one; everything downstream treats next_id as exclusive.
   */
  async nextIds(processors: readonly string[]): Promise<number[]> {
    const res = await this.rpc.batch(processors.map((p) => this.ethCall(p, SEL.nextId)))
    return res.map((r) => Number(decodeUint(unwrap(r))) + 1)
  }

  /** circuitInfo + netlist + ownerOf for each id, three calls per circuit. */
  async circuits(processor: string, ids: readonly number[]): Promise<CircuitReadResult[]> {
    const calls = ids.flatMap((id) => [
      this.ethCall(processor, encodeCall(SEL.circuitInfo, id)),
      this.ethCall(processor, encodeCall(SEL.netlist, id)),
      this.ethCall(processor, encodeCall(SEL.ownerOf, id)),
    ])
    const res = await this.rpc.batch(calls)
    return ids.map((id, k) => {
      const [info, net, own] = [res[k * 3]!, res[k * 3 + 1]!, res[k * 3 + 2]!]
      for (const r of [info, net]) {
        if (!r.ok) {
          if (r.error instanceof RevertError) return { id, missing: r.error.message }
          throw r.error
        }
      }
      const i = info.ok ? (info.result as string) : ''
      if (!own.ok && !(own.error instanceof RevertError)) throw own.error
      return {
        id,
        nIn: Number(decodeUint(i, 0)),
        nOut: Number(decodeUint(i, 1)),
        nState: Number(decodeUint(i, 2)),
        gateCount: Number(decodeUint(i, 3)),
        netlist: decodeBytes(net.ok ? (net.result as string) : ''),
        owner: own.ok ? decodeAddress(own.result as string) : null,
      }
    })
  }

  /** Adapter for @zhen/core loadCircuit (REF targets not yet in the local index). */
  source = async (cpu: string, id: bigint): Promise<StoredCircuit | undefined> => {
    const [r] = await this.circuits(cpu, [Number(id)])
    return !r || 'missing' in r ? undefined : { netlist: r.netlist, nIn: r.nIn, nOut: r.nOut }
  }
}
