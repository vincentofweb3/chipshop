// Hex and bit-vector helpers. Bit packing follows TAP-02 §5: bit i is bit (i mod 8)
// of byte floor(i / 8), least significant bit first.

const HEX_RE = /^(0x)?([0-9a-fA-F]{2})*$/

/** Parse hex with or without a 0x prefix. Throws on odd length or non-hex characters. */
export function hexToBytes(hex: string): Uint8Array {
  if (!HEX_RE.test(hex)) throw new Error('invalid hex string')
  const body = hex.startsWith('0x') ? hex.slice(2) : hex
  const out = new Uint8Array(body.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(body.slice(i * 2, i * 2 + 2), 16)
  return out
}

/** Lowercase hex with a 0x prefix. */
export function bytesToHex(bytes: Uint8Array): string {
  let s = '0x'
  for (const b of bytes) s += b.toString(16).padStart(2, '0')
  return s
}

/** Read bit i leniently: bits past the end of the byte string read as 0 (TAP-02 §5). */
export function readBit(bytes: Uint8Array, i: number): number {
  const byte = bytes[i >> 3]
  return byte === undefined ? 0 : (byte >> (i & 7)) & 1
}

/** Pack n bits from a bit source into exactly ceil(n / 8) bytes, unused high bits zero. */
export function packBits(n: number, bit: (i: number) => number): Uint8Array {
  const out = new Uint8Array((n + 7) >> 3)
  for (let i = 0; i < n; i++) if (bit(i)) out[i >> 3]! |= 1 << (i & 7)
  return out
}
