import { sha256 } from "@noble/hashes/sha256.js";
import { bytesToHex } from "@noble/hashes/utils.js";

/** Raw SHA-256 digest bytes (32 bytes). */
export function sha256Bytes(data: Uint8Array): Uint8Array {
  return sha256(data);
}

/** SHA-256 digest as a lowercase `0x`-prefixed hex string (bytes32 form, for on-chain comparison). */
export function sha256Hex(data: Uint8Array): string {
  return `0x${bytesToHex(sha256(data))}`;
}
