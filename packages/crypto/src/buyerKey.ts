// Buyer key derivation (CLAUDE.md §5).
//
// The buyer signs a fixed `personal_sign` message once with their wallet; we
// deterministically derive an X25519 keypair from that signature. Same wallet
// + same signature => same key, on any device, with no local secret storage
// (the Library can be rebuilt by re-signing).

import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha256.js";
import { hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { x25519 } from "@noble/curves/ed25519.js";
import { checksumAddress } from "./checksum.js";

export const BUYER_KEY_SALT = "chipshop";
export const BUYER_KEY_INFO = "x25519-v1";
export const CHIPSHOP_CHAIN_ID = 196;

/**
 * The exact fixed text the buyer's wallet must `personal_sign` over. Must
 * match byte-for-byte on every client (web app, MCP agent) since the
 * signature is the sole input to key derivation.
 */
export function buyerKeySignMessage(address: string, chainId: number = CHIPSHOP_CHAIN_ID): string {
  const checksummed = checksumAddress(address);
  return (
    `ChipShop key v1\n` +
    `This signature derives your private decryption key. Never sign this on other sites.\n` +
    `Address: ${checksummed}\n` +
    `Chain: ${chainId}`
  );
}

export interface BuyerKeyPair {
  /** HKDF output, used directly as the X25519 secret scalar (32 bytes). */
  sk: Uint8Array;
  /** X25519 public key derived from `sk` -- this is the on-chain/off-chain `buyerKey` (32 bytes). */
  buyerKey: Uint8Array;
}

/**
 * Derives the buyer's X25519 keypair from their wallet signature.
 *
 * sk = HKDF-SHA256(ikm = signature, salt = "chipshop", info = "x25519-v1", 32)
 * buyerKey = X25519 pub(sk)
 *
 * Deterministic: calling this twice with the same signature yields the same
 * {sk, buyerKey} every time, byte for byte.
 */
export function deriveBuyerKey(signature: Uint8Array | string): BuyerKeyPair {
  const sigBytes = typeof signature === "string" ? hexToBytes(stripHexPrefix(signature)) : signature;
  const sk = hkdf(sha256, sigBytes, utf8ToBytes(BUYER_KEY_SALT), utf8ToBytes(BUYER_KEY_INFO), 32);
  const buyerKey = x25519.getPublicKey(sk);
  return { sk, buyerKey };
}

function stripHexPrefix(hex: string): string {
  return hex.startsWith("0x") || hex.startsWith("0X") ? hex.slice(2) : hex;
}
