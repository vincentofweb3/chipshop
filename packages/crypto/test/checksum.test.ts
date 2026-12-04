import { describe, expect, it } from "vitest";
import { checksumAddress, isValidChecksumAddress } from "../src/checksum.js";

describe("checksumAddress", () => {
  // Canonical EIP-55 test vectors from the spec.
  const vectors = [
    "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
    "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359",
    "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB",
    "0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb",
  ];

  it("matches canonical EIP-55 vectors", () => {
    for (const v of vectors) {
      expect(checksumAddress(v.toLowerCase())).toBe(v);
      expect(checksumAddress(v.toUpperCase().replace("0X", "0x"))).toBe(v);
      expect(isValidChecksumAddress(v)).toBe(true);
    }
  });

  it("rejects malformed input", () => {
    expect(() => checksumAddress("0x1234")).toThrow();
    expect(() => checksumAddress("not an address")).toThrow();
  });

  it("isValidChecksumAddress is false for wrong casing", () => {
    expect(isValidChecksumAddress("0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed")).toBe(false);
  });
});
