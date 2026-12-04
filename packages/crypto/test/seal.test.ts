import { describe, expect, it } from "vitest";
import { x25519 } from "@noble/curves/ed25519.js";
import { randomBytes } from "@noble/hashes/utils.js";
import { SEALED_LEN, seal, unseal } from "../src/seal.js";
import { generateX25519KeyPair } from "../src/keypair.js";

describe("seal / unseal round-trip", () => {
  it("produces exactly 104 bytes: eph32 | nonce24 | ct48", () => {
    const { publicKey } = generateX25519KeyPair();
    const K = randomBytes(32);
    const sealed = seal(publicKey, K);
    expect(sealed.length).toBe(104);
    expect(sealed.length).toBe(SEALED_LEN);
  });

  it("round-trips: unseal recovers the original 32-byte key", () => {
    const { secretKey, publicKey } = generateX25519KeyPair();
    const K = randomBytes(32);
    const sealed = seal(publicKey, K);
    const recovered = unseal(secretKey, sealed);
    expect(recovered).toEqual(K);
  });

  it("matches the delivery flow: seal to service pubkey, then reseal to buyer pubkey", () => {
    const service = generateX25519KeyPair();
    const buyer = generateX25519KeyPair();
    const K = randomBytes(32);

    // Seller seals K to the delivery service's pubkey at upload time.
    const sealedForService = seal(service.publicKey, K);
    // Delivery worker opens it...
    const opened = unseal(service.secretKey, sealedForService);
    expect(opened).toEqual(K);
    // ...then reseals to the buyer's buyerKey.
    const sealedForBuyer = seal(buyer.publicKey, opened);
    const buyerRecovered = unseal(buyer.secretKey, sealedForBuyer);
    expect(buyerRecovered).toEqual(K);
  });

  it("each seal() call is non-deterministic (fresh ephemeral key + nonce)", () => {
    const { publicKey } = generateX25519KeyPair();
    const K = randomBytes(32);
    const a = seal(publicKey, K);
    const b = seal(publicKey, K);
    expect(a).not.toEqual(b);
  });

  it("fails closed with the wrong recipient secret key", () => {
    const { publicKey } = generateX25519KeyPair();
    const wrongRecipient = generateX25519KeyPair();
    const K = randomBytes(32);
    const sealed = seal(publicKey, K);
    expect(() => unseal(wrongRecipient.secretKey, sealed)).toThrow();
  });

  it("fails closed when the sealed bytes are tampered with", () => {
    const { secretKey, publicKey } = generateX25519KeyPair();
    const K = randomBytes(32);
    const sealed = seal(publicKey, K);
    const tampered = sealed.slice();
    tampered[tampered.length - 1] ^= 0x01; // flip a byte inside the ciphertext/tag
    expect(() => unseal(secretKey, tampered)).toThrow();
  });

  it("rejects wrong-length inputs", () => {
    const { secretKey, publicKey } = generateX25519KeyPair();
    expect(() => seal(publicKey, randomBytes(16))).toThrow();
    expect(() => seal(randomBytes(16), randomBytes(32))).toThrow();
    expect(() => unseal(secretKey, randomBytes(50))).toThrow();
  });

  it("interoperates with raw @noble/curves x25519 keys (no hidden assumptions)", () => {
    const sk = x25519.utils.randomPrivateKey();
    const pub = x25519.getPublicKey(sk);
    const K = randomBytes(32);
    const sealed = seal(pub, K);
    expect(unseal(sk, sealed)).toEqual(K);
  });
});
