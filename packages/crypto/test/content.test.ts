import { describe, expect, it } from "vitest";
import { randomBytes } from "@noble/hashes/utils.js";
import { CiphertextFormatError, FRAME_SIZE, HEADER_LEN, decryptFile, encryptFile } from "../src/content.js";
import { sha256Hex } from "../src/hash.js";

// The platform Web Crypto `getRandomValues` (which @noble/hashes' randomBytes
// uses) caps a single call at 65,536 bytes. Test fixtures need multi-MiB
// buffers, so chunk the calls.
function bigRandomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  const CHUNK = 65536;
  for (let offset = 0; offset < n; offset += CHUNK) {
    out.set(randomBytes(Math.min(CHUNK, n - offset)), offset);
  }
  return out;
}

describe("encryptFile / decryptFile round-trip", () => {
  it("round-trips a small (single-frame) file", () => {
    const plaintext = new TextEncoder().encode("hello chipshop, this is a small file");
    const { ciphertext, key, plainSha256, cipherSha256 } = encryptFile(plaintext);

    expect(plainSha256).toBe(sha256Hex(plaintext));
    expect(cipherSha256).toBe(sha256Hex(ciphertext));
    expect(ciphertext.length).toBeGreaterThan(HEADER_LEN);

    const { plaintext: recovered, plainSha256: recoveredSha } = decryptFile(ciphertext, key);
    expect(recovered).toEqual(plaintext);
    expect(recoveredSha).toBe(plainSha256);
  });

  it("round-trips an empty file", () => {
    const plaintext = new Uint8Array(0);
    const { ciphertext, key } = encryptFile(plaintext);
    const { plaintext: recovered } = decryptFile(ciphertext, key);
    expect(recovered).toEqual(plaintext);
  });

  it("round-trips a >1 MiB (multi-frame) file", () => {
    const size = FRAME_SIZE * 2 + 12345; // forces 3 frames, last one partial
    const plaintext = bigRandomBytes(size);
    const { ciphertext, key, plainSha256, cipherSha256 } = encryptFile(plaintext);

    expect(plainSha256).toBe(sha256Hex(plaintext));
    expect(cipherSha256).toBe(sha256Hex(ciphertext));

    const { plaintext: recovered, plainSha256: recoveredSha } = decryptFile(ciphertext, key);
    expect(recovered).toEqual(plaintext);
    expect(recoveredSha).toBe(plainSha256);
  });

  it("round-trips a file that is an exact multiple of the frame size", () => {
    const plaintext = bigRandomBytes(FRAME_SIZE * 2);
    const { ciphertext, key } = encryptFile(plaintext);
    const { plaintext: recovered } = decryptFile(ciphertext, key);
    expect(recovered).toEqual(plaintext);
  });

  it("uses a caller-supplied key when given one", () => {
    const key = randomBytes(32);
    const plaintext = new TextEncoder().encode("fixed key test");
    const { key: usedKey } = encryptFile(plaintext, key);
    expect(usedKey).toEqual(key);
    const { ciphertext } = encryptFile(plaintext, key);
    const { plaintext: recovered } = decryptFile(ciphertext, key);
    expect(recovered).toEqual(plaintext);
  });

  it("each call produces different ciphertext for the same plaintext+key (random nonce)", () => {
    const key = randomBytes(32);
    const plaintext = new TextEncoder().encode("same plaintext, same key");
    const a = encryptFile(plaintext, key);
    const b = encryptFile(plaintext, key);
    expect(a.ciphertext).not.toEqual(b.ciphertext);
  });
});

describe("tamper detection", () => {
  it("fails closed when a ciphertext byte is flipped (does not return garbage silently)", () => {
    const plaintext = bigRandomBytes(FRAME_SIZE + 500); // multi-frame, so we can target frame 0's body
    const { ciphertext, key } = encryptFile(plaintext);

    const tampered = ciphertext.slice();
    const flipIndex = HEADER_LEN + 10; // inside the first frame's ciphertext body
    tampered[flipIndex] ^= 0x01;

    expect(() => decryptFile(tampered, key)).toThrow();
  });

  it("fails closed when the last frame's tag is flipped", () => {
    const plaintext = bigRandomBytes(FRAME_SIZE + 500);
    const { ciphertext, key } = encryptFile(plaintext);
    const tampered = ciphertext.slice();
    tampered[tampered.length - 1] ^= 0x01;
    expect(() => decryptFile(tampered, key)).toThrow();
  });

  it("fails closed when decrypting with the wrong key", () => {
    const plaintext = new TextEncoder().encode("wrong key test");
    const { ciphertext } = encryptFile(plaintext);
    const wrongKey = randomBytes(32);
    expect(() => decryptFile(ciphertext, wrongKey)).toThrow();
  });

  it("rejects truncated ciphertext (missing final frame bytes)", () => {
    const plaintext = bigRandomBytes(FRAME_SIZE + 500);
    const { ciphertext, key } = encryptFile(plaintext);
    const truncated = ciphertext.slice(0, ciphertext.length - 5);
    expect(() => decryptFile(truncated, key)).toThrow();
  });

  it("rejects bad magic / header", () => {
    const plaintext = new TextEncoder().encode("bad header test");
    const { ciphertext, key } = encryptFile(plaintext);
    const bad = ciphertext.slice();
    bad[0] ^= 0xff;
    expect(() => decryptFile(bad, key)).toThrow(CiphertextFormatError);
  });

  it("detects a swapped frame order (AAD binds frame index)", () => {
    // Build a 2-frame ciphertext with BOTH frames full-size (so they're the
    // same ciphertext length and the swap is a clean splice), then swap the
    // two frames' positions. The AAD (frame index + "is last") must make
    // decryption of the swapped buffer fail even though the bytes are
    // otherwise exactly the ones produced by a real encryption.
    const plaintext = bigRandomBytes(FRAME_SIZE * 2);
    const { ciphertext, key } = encryptFile(plaintext);
    const frameCtLen = FRAME_SIZE + 16; // every frame here is full-size
    const frame0End = HEADER_LEN + frameCtLen;
    const frame1End = frame0End + frameCtLen;
    expect(frame1End).toBe(ciphertext.length);

    const header = ciphertext.subarray(0, HEADER_LEN);
    const frame0 = ciphertext.subarray(HEADER_LEN, frame0End);
    const frame1 = ciphertext.subarray(frame0End, frame1End);

    const swapped = new Uint8Array(ciphertext.length);
    swapped.set(header, 0);
    swapped.set(frame1, HEADER_LEN); // frame1's bytes now sit at index 0's position
    swapped.set(frame0, frame0End); // frame0's bytes now sit at index 1's position

    expect(() => decryptFile(swapped, key)).toThrow();
  });
});
