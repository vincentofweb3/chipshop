import { describe, expect, it } from "vitest";
import { randomBytes } from "@noble/hashes/utils.js";
import { buyerKeySignMessage, deriveBuyerKey } from "../src/buyerKey.js";

describe("buyerKeySignMessage", () => {
  it("builds the exact fixed text from CLAUDE.md §5", () => {
    const address = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
    const msg = buyerKeySignMessage(address, 196);
    expect(msg).toBe(
      "ChipShop key v1\n" +
        "This signature derives your private decryption key. Never sign this on other sites.\n" +
        "Address: 0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed\n" +
        "Chain: 196",
    );
  });

  it("checksums a lowercase address and defaults chain to 196", () => {
    const msg = buyerKeySignMessage("0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed");
    expect(msg).toContain("Address: 0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed");
    expect(msg).toContain("Chain: 196");
  });
});

describe("deriveBuyerKey", () => {
  it("is deterministic: same signature -> same sk and buyerKey, every time", () => {
    const sig = randomBytes(65); // typical personal_sign length
    const a = deriveBuyerKey(sig);
    const b = deriveBuyerKey(sig);
    const c = deriveBuyerKey(sig); // third call, to rule out any hidden mutable state
    expect(a.sk).toEqual(b.sk);
    expect(a.sk).toEqual(c.sk);
    expect(a.buyerKey).toEqual(b.buyerKey);
    expect(a.buyerKey).toEqual(c.buyerKey);
  });

  it("accepts a 0x-prefixed hex string identically to raw bytes", () => {
    const sig = randomBytes(65);
    const hex = `0x${Array.from(sig)
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("")}`;
    const fromBytes = deriveBuyerKey(sig);
    const fromHex = deriveBuyerKey(hex);
    expect(fromHex.sk).toEqual(fromBytes.sk);
    expect(fromHex.buyerKey).toEqual(fromBytes.buyerKey);
  });

  it("different signatures produce different keys", () => {
    const a = deriveBuyerKey(randomBytes(65));
    const b = deriveBuyerKey(randomBytes(65));
    expect(a.buyerKey).not.toEqual(b.buyerKey);
  });

  it("buyerKey is a 32-byte X25519 public key, sk is a 32-byte scalar", () => {
    const { sk, buyerKey } = deriveBuyerKey(randomBytes(65));
    expect(sk.length).toBe(32);
    expect(buyerKey.length).toBe(32);
  });
});
