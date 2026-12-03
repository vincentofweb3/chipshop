// Opt-in: compares the local evaluator with real X Layer processors (eval / step / circuitInfo).
// Run with ZHEN_LIVE=1 npx vitest run test/live.test.ts
import { describe, expect, it } from 'vitest'
import { beat, bytesToHex, hexToBytes, loadCircuit } from '../src/index.js'
import type { StoredCircuit } from '../src/index.js'

const RPC = process.env.ZHEN_RPC ?? 'https://rpc.xlayer.tech'
const FAB_GENISIS = '0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6'
const MY4004 = '0x0565ea48ca41ae559d8d491dbb0a9ec945db551b'
const SEL = { info: '0x084d60f1', netlist: '0x3fc4be56', eval: '0x934d06ea', step: '0xe8281a1a' }
const VECTORS_PER_CIRCUIT = 6

const word = (n: bigint | number): string => BigInt(n).toString(16).padStart(64, '0')
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

async function call(to: string, data: string): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(RPC, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data }, 'latest'] }),
    })
    const json = (await res.json()) as { result?: string; error?: { message: string } }
    if (json.result) return json.result
    if (json.error && !/rate|limit|busy/i.test(json.error.message)) throw new Error(json.error.message)
    await sleep(400 * (attempt + 1))
  }
  throw new Error('rpc retries exhausted')
}

/** ABI-encode (bytes...) dynamic args after static words. */
function encodeBytesArgs(staticWords: string[], blobs: Uint8Array[]): string {
  const head: string[] = [...staticWords]
  const tail: string[] = []
  let offset = (staticWords.length + blobs.length) * 32
  for (const b of blobs) {
    head.push(word(offset))
    const hex = bytesToHex(b).slice(2).padEnd(Math.ceil(b.length / 32) * 64, '0')
    tail.push(word(b.length) + hex)
    offset += 32 + Math.ceil(b.length / 32) * 32
  }
  return head.join('') + tail.join('')
}

/** Read the n-th dynamic `bytes` return value. */
function decodeBytesAt(ret: string, index: number): Uint8Array {
  const body = ret.slice(2)
  const off = parseInt(body.slice(index * 64, index * 64 + 64), 16) * 2
  const len = parseInt(body.slice(off, off + 64), 16)
  return hexToBytes(body.slice(off + 64, off + 64 + len * 2))
}

async function info(cpu: string, id: bigint): Promise<number[]> {
  const r = (await call(cpu, SEL.info + word(id))).slice(2)
  return [0, 1, 2, 3].map((k) => parseInt(r.slice(k * 64, k * 64 + 64), 16))
}

const source = async (cpu: string, id: bigint): Promise<StoredCircuit | undefined> => {
  try {
    const [nIn, nOut] = await info(cpu, id)
    return { netlist: decodeBytesAt(await call(cpu, SEL.netlist + word(id)), 0), nIn: nIn!, nOut: nOut! }
  } catch (e) {
    if (e instanceof Error && /no circuit/.test(e.message)) return undefined
    throw e
  }
}

const randomBytes = (bits: number, seed: number): Uint8Array => {
  let x = seed || 1
  return Uint8Array.from({ length: Math.ceil(bits / 8) }, () => {
    x = (x * 1103515245 + 12345) & 0x7fffffff
    return x & 0xff
  })
}

describe.skipIf(!process.env.ZHEN_LIVE)('live X Layer processors', () => {
  const cases: [string, bigint][] = [
    [FAB_GENISIS, 1n],
    [FAB_GENISIS, 49n], // LATCH circuit (Forgeout notes)
    [FAB_GENISIS, 65n],
    [FAB_GENISIS, 310n], // 3,088-byte design copied 212 times
    [MY4004, 1n],
    [MY4004, 50n],
    // Real REF circuits found by the full index (with state inside REF targets).
    [FAB_GENISIS, 6147n],
    ['0x99081e1d0ce916cd5b2c53e769dfc3b000bfe9a4', 16n],
    ['0xb00f10bb4b2f32c561bf90e205e543d0a2395971', 5n],
  ]
  for (const [cpu, id] of cases) {
    it(`${cpu.slice(0, 8)} #${id} matches circuitInfo and onchain beats`, async () => {
      const c = await loadCircuit(source, cpu, id)
      expect(c).toBeDefined()
      const [nIn, nOut, nState, gateCount] = await info(cpu, id)
      expect([c!.nIn, c!.nOut, c!.nState, c!.gateCount]).toEqual([nIn, nOut, nState, gateCount])
      for (let v = 0; v < VECTORS_PER_CIRCUIT; v++) {
        const inputs = randomBytes(c!.nIn, v + 1)
        const state = randomBytes(c!.nState, v + 101)
        const local = beat(c!, state, inputs)
        if (c!.nState === 0) {
          const ret = await call(cpu, SEL.eval + encodeBytesArgs([word(id)], [inputs]))
          expect(bytesToHex(local.outputs)).toBe(bytesToHex(decodeBytesAt(ret, 0)))
        } else {
          const ret = await call(cpu, SEL.step + encodeBytesArgs([word(id)], [state, inputs]))
          expect(bytesToHex(local.newState)).toBe(bytesToHex(decodeBytesAt(ret, 0)))
          expect(bytesToHex(local.outputs)).toBe(bytesToHex(decodeBytesAt(ret, 1)))
        }
      }
    }, 120_000)
  }
})
