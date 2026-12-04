// Content encryption (CLAUDE.md §5): XChaCha20-Poly1305 in 1 MiB frames.
//
// Container layout (all integers big-endian):
//
//   header (38 bytes)
//     magic      4 bytes   "CSHP"
//     version    2 bytes   u16, currently 1
//     frameSize  4 bytes   u32, plaintext bytes per frame (1 MiB)
//     frameCount 4 bytes   u32, number of frames (>= 1, even for an empty file)
//     baseNonce  24 bytes  random, XOR'd per-frame with the frame index
//   frame[0..frameCount-1]
//     each frame is XChaCha20-Poly1305 ciphertext (plaintext chunk + 16-byte
//     tag) for up to `frameSize` plaintext bytes; only the last frame may be
//     shorter.
//
// Per-frame nonce = baseNonce XOR (frameIndex as an 8-byte big-endian counter
// placed in the low 8 bytes of the 24-byte nonce), matching CLAUDE.md's
// "nonce = random24 ⊕ frameIndex".
//
// Per-frame AAD binds the magic, frame index and "is this the last frame"
// flag into the tag, so frames cannot be reordered, duplicated, or have the
// stream truncated early without the final MAC check failing.

import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { concatBytes, equalBytes } from "@noble/ciphers/utils.js";
import { randomBytes } from "@noble/hashes/utils.js";
import { sha256Hex } from "./hash.js";

export const MAGIC = new Uint8Array([0x43, 0x53, 0x48, 0x50]); // "CSHP"
export const VERSION = 1;
export const FRAME_SIZE = 1024 * 1024; // 1 MiB
export const NONCE_LEN = 24;
export const TAG_LEN = 16;
export const HEADER_LEN = 4 + 2 + 4 + 4 + NONCE_LEN; // 38 bytes
export const KEY_LEN = 32;

export class CiphertextFormatError extends Error {}

function u16be(n: number): Uint8Array {
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, n, false);
  return b;
}

function u32be(n: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, false);
  return b;
}

function readU16be(b: Uint8Array, offset: number): number {
  return new DataView(b.buffer, b.byteOffset + offset, 2).getUint16(0, false);
}

function readU32be(b: Uint8Array, offset: number): number {
  return new DataView(b.buffer, b.byteOffset + offset, 4).getUint32(0, false);
}

function frameNonce(baseNonce: Uint8Array, frameIndex: number): Uint8Array {
  const nonce = baseNonce.slice();
  // frameIndex fits comfortably in 53 bits; frame counts in this app are tiny.
  let n = frameIndex;
  for (let i = NONCE_LEN - 1; i >= NONCE_LEN - 8; i--) {
    nonce[i] ^= n & 0xff;
    n = Math.floor(n / 256);
  }
  return nonce;
}

function frameAad(frameIndex: number, isLast: boolean): Uint8Array {
  return concatBytes(MAGIC, u32be(frameIndex), new Uint8Array([isLast ? 1 : 0]));
}

export interface EncryptResult {
  /** Full container: header + all encrypted frames. */
  ciphertext: Uint8Array;
  /** The random 32-byte content key K used for this file (caller must seal/store it). */
  key: Uint8Array;
  plainSha256: string;
  cipherSha256: string;
}

/**
 * Encrypts `plaintext` under a fresh (or caller-supplied) 32-byte key K,
 * producing the CSHP v1 framed container described above.
 */
export function encryptFile(plaintext: Uint8Array, key?: Uint8Array): EncryptResult {
  const K = key ?? randomBytes(KEY_LEN);
  if (K.length !== KEY_LEN) {
    throw new Error(`key must be ${KEY_LEN} bytes, got ${K.length}`);
  }

  const frameCount = Math.max(1, Math.ceil(plaintext.length / FRAME_SIZE));
  const baseNonce = randomBytes(NONCE_LEN);

  const header = concatBytes(MAGIC, u16be(VERSION), u32be(FRAME_SIZE), u32be(frameCount), baseNonce);

  const frames: Uint8Array[] = [];
  for (let i = 0; i < frameCount; i++) {
    const start = i * FRAME_SIZE;
    const end = Math.min(start + FRAME_SIZE, plaintext.length);
    const chunk = plaintext.subarray(start, end);
    const isLast = i === frameCount - 1;
    const nonce = frameNonce(baseNonce, i);
    const aad = frameAad(i, isLast);
    frames.push(xchacha20poly1305(K, nonce, aad).encrypt(chunk));
  }

  const ciphertext = concatBytes(header, ...frames);
  return {
    ciphertext,
    key: K,
    plainSha256: sha256Hex(plaintext),
    cipherSha256: sha256Hex(ciphertext),
  };
}

export interface DecryptResult {
  plaintext: Uint8Array;
  plainSha256: string;
}

/**
 * Decrypts a CSHP v1 container produced by `encryptFile`. Throws
 * `CiphertextFormatError` on a malformed header, and the underlying AEAD's
 * error (tag mismatch) if any frame was tampered with -- it never returns
 * silently-wrong plaintext.
 */
export function decryptFile(ciphertext: Uint8Array, key: Uint8Array): DecryptResult {
  if (key.length !== KEY_LEN) {
    throw new Error(`key must be ${KEY_LEN} bytes, got ${key.length}`);
  }
  if (ciphertext.length < HEADER_LEN) {
    throw new CiphertextFormatError("ciphertext shorter than header");
  }
  if (!equalBytes(ciphertext.subarray(0, 4), MAGIC)) {
    throw new CiphertextFormatError("bad magic");
  }
  const version = readU16be(ciphertext, 4);
  if (version !== VERSION) {
    throw new CiphertextFormatError(`unsupported version ${version}`);
  }
  const frameSize = readU32be(ciphertext, 6);
  const frameCount = readU32be(ciphertext, 10);
  if (frameSize <= 0 || frameCount <= 0) {
    throw new CiphertextFormatError("invalid frameSize/frameCount");
  }
  const baseNonce = ciphertext.subarray(14, 14 + NONCE_LEN);

  const fullFrameCtLen = frameSize + TAG_LEN;
  let offset = HEADER_LEN;
  const plainFrames: Uint8Array[] = [];
  for (let i = 0; i < frameCount; i++) {
    const isLast = i === frameCount - 1;
    const ctLen = isLast ? ciphertext.length - offset : fullFrameCtLen;
    if (ctLen < TAG_LEN || offset + ctLen > ciphertext.length) {
      throw new CiphertextFormatError(`truncated frame ${i}`);
    }
    const frameCt = ciphertext.subarray(offset, offset + ctLen);
    offset += ctLen;
    const nonce = frameNonce(baseNonce, i);
    const aad = frameAad(i, isLast);
    // xchacha20poly1305(...).decrypt throws on tag mismatch -- fails closed.
    const pt = xchacha20poly1305(key, nonce, aad).decrypt(frameCt);
    plainFrames.push(pt);
  }
  if (offset !== ciphertext.length) {
    throw new CiphertextFormatError("trailing bytes after last frame");
  }

  const plaintext = concatBytes(...plainFrames);
  return { plaintext, plainSha256: sha256Hex(plaintext) };
}
