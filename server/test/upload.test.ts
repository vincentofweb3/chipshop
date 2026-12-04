import { describe, expect, it } from "vitest";
import { sha256Hex } from "@chipshop/crypto";
import { chunkForSiteRegistry, validateUploadRequest, MAX_UPLOAD_BYTES } from "../src/routes/upload.js";

describe("chunkForSiteRegistry", () => {
  it("puts everything in `first` when data fits in one chunk", () => {
    const data = new Uint8Array(100);
    const { first, rest } = chunkForSiteRegistry(data, 24000);
    expect(first.length).toBe(100);
    expect(rest).toHaveLength(0);
  });

  it("splits data larger than the chunk size into first + rest[]", () => {
    const data = new Uint8Array(24000 * 2 + 500);
    const { first, rest } = chunkForSiteRegistry(data, 24000);
    expect(first.length).toBe(24000);
    expect(rest).toHaveLength(2);
    expect(rest[0]!.length).toBe(24000);
    expect(rest[1]!.length).toBe(500);
    // Every byte accounted for exactly once.
    expect(first.length + rest.reduce((n, c) => n + c.length, 0)).toBe(data.length);
  });

  it("handles a size that is an exact multiple of the chunk size", () => {
    const data = new Uint8Array(24000 * 3);
    const { first, rest } = chunkForSiteRegistry(data, 24000);
    expect(first.length).toBe(24000);
    expect(rest).toHaveLength(2);
    expect(rest.every((c) => c.length === 24000)).toBe(true);
  });
});

describe("validateUploadRequest", () => {
  it("accepts a correctly-hashed ciphertext", () => {
    const ciphertext = new TextEncoder().encode("some ciphertext bytes");
    expect(() =>
      validateUploadRequest({ ciphertext, cipherSha256: sha256Hex(ciphertext), seller: "0xabc" }),
    ).not.toThrow();
  });

  it("rejects a cipherSha256 mismatch", () => {
    const ciphertext = new TextEncoder().encode("some ciphertext bytes");
    expect(() =>
      validateUploadRequest({ ciphertext, cipherSha256: "0x" + "00".repeat(32), seller: "0xabc" }),
    ).toThrow();
  });

  it("rejects an empty ciphertext", () => {
    const ciphertext = new Uint8Array(0);
    expect(() =>
      validateUploadRequest({ ciphertext, cipherSha256: sha256Hex(ciphertext), seller: "0xabc" }),
    ).toThrow();
  });

  it("rejects ciphertext over the 50MB MVP cap", () => {
    const ciphertext = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    expect(() =>
      validateUploadRequest({ ciphertext, cipherSha256: sha256Hex(ciphertext), seller: "0xabc" }),
    ).toThrow();
  });
});
