import { describe, expect, it } from "vitest";
import { computeBuyNonce } from "../src/lib/buyNonce.js";

const MARKET = "0x1111111111111111111111111111111111111111" as const;
const BUYER_KEY = ("0x" + "aa".repeat(32)) as `0x${string}`;
const SALT = ("0x" + "bb".repeat(32)) as `0x${string}`;

describe("computeBuyNonce", () => {
  it("is deterministic for the same inputs", () => {
    const a = computeBuyNonce(MARKET, 10n, 5, BUYER_KEY, SALT);
    const b = computeBuyNonce(MARKET, 10n, 5, BUYER_KEY, SALT);
    expect(a).toBe(b);
  });

  it("changes if productId changes (this is what stops the front-run attack)", () => {
    const a = computeBuyNonce(MARKET, 10n, 5, BUYER_KEY, SALT);
    const b = computeBuyNonce(MARKET, 11n, 5, BUYER_KEY, SALT);
    expect(a).not.toBe(b);
  });

  it("changes if userInputs, buyerKey, salt, or market changes", () => {
    const base = computeBuyNonce(MARKET, 10n, 5, BUYER_KEY, SALT);
    expect(computeBuyNonce(MARKET, 10n, 6, BUYER_KEY, SALT)).not.toBe(base);
    expect(computeBuyNonce(MARKET, 10n, 5, ("0x" + "cc".repeat(32)) as `0x${string}`, SALT)).not.toBe(base);
    expect(computeBuyNonce(MARKET, 10n, 5, BUYER_KEY, ("0x" + "dd".repeat(32)) as `0x${string}`)).not.toBe(base);
    expect(
      computeBuyNonce("0x2222222222222222222222222222222222222222", 10n, 5, BUYER_KEY, SALT),
    ).not.toBe(base);
  });

  it("produces a 32-byte hex value", () => {
    const n = computeBuyNonce(MARKET, 10n, 5, BUYER_KEY, SALT);
    expect(n).toMatch(/^0x[0-9a-f]{64}$/);
  });
});
