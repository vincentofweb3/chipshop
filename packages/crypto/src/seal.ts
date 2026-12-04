// ECIES-style sealing of a content key to an X25519 public key (CLAUDE.md §5).
//
// seal(pub, K)  -- used both to seal K to the delivery service's X25519
//                  pubkey (sellers, at upload time) and to reseal K to the
//                  buyer's `buyerKey` (delivery worker, at delivery time).
// unseal(sk, s) -- the recipient's side; used by the delivery worker to open
//                  `sealedKeyForService`.
//
// Layout: eph32 | nonce24 | ct48  (= 104 bytes exactly: 32-byte K + 16-byte
// Poly1305 tag).

import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { concatBytes } from "@noble/ciphers/utils.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha256.js";
import { randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { x25519 } from "@noble/curves/ed25519.js";

export const SEAL_INFO = "chipshop-seal-v1";
export const SEALED_LEN = 32 + 24 + (32 + 16); // eph32 | nonce24 | ct48 = 104

function sealKey(shared: Uint8Array): Uint8Array {
  return hkdf(sha256, shared, undefined, utf8ToBytes(SEAL_INFO), 32);
}

/**
 * Encrypts `plaintextKey` (expected to be the 32-byte content key K) to the
 * recipient's X25519 public key `recipientPub`. Returns exactly 104 bytes:
 * eph32 | nonce24 | ct48.
 */
export function seal(recipientPub: Uint8Array, plaintextKey: Uint8Array): Uint8Array {
  if (recipientPub.length !== 32) {
    throw new Error(`recipientPub must be 32 bytes, got ${recipientPub.length}`);
  }
  if (plaintextKey.length !== 32) {
    throw new Error(`plaintextKey must be 32 bytes, got ${plaintextKey.length}`);
  }
  const ephSk = x25519.utils.randomPrivateKey();
  const ephPub = x25519.getPublicKey(ephSk);
  const shared = x25519.getSharedSecret(ephSk, recipientPub);
  const key = sealKey(shared);
  const nonce = randomBytes(24);
  const ct = xchacha20poly1305(key, nonce).encrypt(plaintextKey); // 32 + 16 = 48 bytes

  const out = concatBytes(ephPub, nonce, ct);
  if (out.length !== SEALED_LEN) {
    throw new Error(`internal error: sealed output is ${out.length} bytes, expected ${SEALED_LEN}`);
  }
  return out;
}

/**
 * Decrypts a `seal()` output using the recipient's X25519 secret key.
 * Returns the original 32-byte plaintext key. Throws (AEAD tag mismatch) if
 * `sealed` was tampered with or sealed to a different recipient.
 */
export function unseal(recipientSecretKey: Uint8Array, sealed: Uint8Array): Uint8Array {
  if (recipientSecretKey.length !== 32) {
    throw new Error(`recipientSecretKey must be 32 bytes, got ${recipientSecretKey.length}`);
  }
  if (sealed.length !== SEALED_LEN) {
    throw new Error(`sealed must be ${SEALED_LEN} bytes, got ${sealed.length}`);
  }
  const ephPub = sealed.subarray(0, 32);
  const nonce = sealed.subarray(32, 32 + 24);
  const ct = sealed.subarray(32 + 24);

  const shared = x25519.getSharedSecret(recipientSecretKey, ephPub);
  const key = sealKey(shared);
  return xchacha20poly1305(key, nonce).decrypt(ct);
}
