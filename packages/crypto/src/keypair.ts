// Small helper for generating a fresh X25519 keypair -- used to generate the
// delivery service's DELIVERY_X25519_SK (and its public key, which is
// published in /.well-known/tapeapi.json).

import { x25519 } from "@noble/curves/ed25519.js";

export interface X25519KeyPair {
  secretKey: Uint8Array;
  publicKey: Uint8Array;
}

export function generateX25519KeyPair(): X25519KeyPair {
  const secretKey = x25519.utils.randomPrivateKey();
  const publicKey = x25519.getPublicKey(secretKey);
  return { secretKey, publicKey };
}

/** Re-derives the public key for an existing secret key (for display/verification). */
export function x25519PublicKeyFrom(secretKey: Uint8Array): Uint8Array {
  return x25519.getPublicKey(secretKey);
}
