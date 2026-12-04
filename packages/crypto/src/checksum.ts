// EIP-55 mixed-case checksum encoding for an Ethereum address. Pure function,
// built only from @noble/hashes (keccak-256) -- no viem/ethers dependency,
// per CLAUDE.md §5 (noble-only crypto package).

import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

const HEX40 = /^[0-9a-fA-F]{40}$/;

/** Returns the EIP-55 checksummed form of a 20-byte hex address (with 0x prefix). */
export function checksumAddress(address: string): string {
  const stripped = address.startsWith("0x") || address.startsWith("0X") ? address.slice(2) : address;
  if (!HEX40.test(stripped)) {
    throw new Error(`invalid address: ${address}`);
  }
  const lower = stripped.toLowerCase();
  const hashHex = bytesToHex(keccak_256(utf8ToBytes(lower)));

  let out = "0x";
  for (let i = 0; i < lower.length; i++) {
    const ch = lower[i];
    if (ch >= "0" && ch <= "9") {
      out += ch;
    } else {
      // Nibble i of the keccak digest of the lowercased address, as hex text.
      const nibble = parseInt(hashHex[i], 16);
      out += nibble >= 8 ? ch.toUpperCase() : ch;
    }
  }
  return out;
}

/** True if `address` is a correctly EIP-55-checksummed string (case-sensitive check). */
export function isValidChecksumAddress(address: string): boolean {
  try {
    return checksumAddress(address) === address;
  } catch {
    return false;
  }
}
