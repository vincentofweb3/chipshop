// Minimal ABI helpers for the few static calls the indexer makes.

import { hexToBytes } from '@zhen/core'

export const word = (n: bigint | number): string => BigInt(n).toString(16).padStart(64, '0')

/** selector + static uint256 arguments. */
export const encodeCall = (selector: string, ...args: (bigint | number)[]): string => selector + args.map(word).join('')

const body = (ret: string): string => (ret.startsWith('0x') ? ret.slice(2) : ret)

export function decodeUint(ret: string, index = 0): bigint {
  const w = body(ret).slice(index * 64, index * 64 + 64)
  if (w.length !== 64) throw new Error(`return data too short for word ${index}`)
  return BigInt(`0x${w}`)
}

export const decodeAddress = (ret: string, index = 0): string => `0x${body(ret).slice(index * 64 + 24, index * 64 + 64)}`

/** Dynamic `bytes` whose offset is in head word `index`. */
export function decodeBytes(ret: string, index = 0): Uint8Array {
  const b = body(ret)
  const off = Number(decodeUint(ret, index)) * 2
  const len = Number(BigInt(`0x${b.slice(off, off + 64)}`))
  if (b.length < off + 64 + len * 2) throw new Error('return data too short for bytes')
  return hexToBytes(b.slice(off + 64, off + 64 + len * 2))
}

/** Dynamic `string` (UTF-8). Invalid sequences are replaced, never thrown. */
export const decodeString = (ret: string, index = 0): string => new TextDecoder().decode(decodeBytes(ret, index))
