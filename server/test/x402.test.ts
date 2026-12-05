import { describe, expect, it } from "vitest";
import { parseX402PaymentHeader, parseX402Query, x402UserInputs } from "../src/routes/x402.js";

const FROM = "0x1111111111111111111111111111111111111111" as const;
const TO = "0x2222222222222222222222222222222222222222" as const;
const HEX32 = ("0x" + "aa".repeat(32)) as `0x${string}`;
const SIG = ("0x" + "bb".repeat(65)) as `0x${string}`;

function b64(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj)).toString("base64");
}

describe("parseX402Query", () => {
  it("accepts a valid use/seats/key combination", () => {
    const q = parseX402Query("2", "1", HEX32);
    expect(q).toEqual({ use: 2, seats: 1, key: HEX32 });
  });

  it("rejects an out-of-range use or seats", () => {
    expect(() => parseX402Query("4", "0", HEX32)).toThrow();
    expect(() => parseX402Query("0", "4", HEX32)).toThrow();
  });

  it("rejects a malformed buyerKey", () => {
    expect(() => parseX402Query("0", "0", "not-hex")).toThrow();
    expect(() => parseX402Query("0", "0", "0x1234")).toThrow();
  });
});

describe("x402UserInputs", () => {
  it("packs use, agent bit, and seats into the 5-bit field", () => {
    // U=2 (0b10), A=1 (always, x402 buyers are agents), S=1 (0b01) -> 0b01100_10 = 0b0_01_1_10 = 0b01110 = 14
    expect(x402UserInputs({ use: 2, seats: 1, key: HEX32 })).toBe((2 & 0b11) | (1 << 2) | ((1 & 0b11) << 3));
  });

  it("always sets the agent bit regardless of isAgent default", () => {
    const withDefault = x402UserInputs({ use: 0, seats: 0, key: HEX32 });
    expect(withDefault & 0b100).toBe(0b100);
  });
});

describe("parseX402PaymentHeader", () => {
  const valid = {
    payload: {
      signature: SIG,
      authorization: { from: FROM, to: TO, value: "500000", validAfter: "0", validBefore: "9999999999", nonce: HEX32, salt: HEX32 },
    },
  };

  it("parses a well-formed payload", () => {
    const parsed = parseX402PaymentHeader(b64(valid));
    expect(parsed.signature).toBe(SIG);
    expect(parsed.authorization.from.toLowerCase()).toBe(FROM.toLowerCase());
    expect(parsed.authorization.value).toBe("500000");
  });

  it("also accepts the payload fields at the top level (no `payload` wrapper)", () => {
    const parsed = parseX402PaymentHeader(b64(valid.payload));
    expect(parsed.signature).toBe(SIG);
  });

  it("rejects non-base64/non-JSON input", () => {
    expect(() => parseX402PaymentHeader("not valid base64 json!!")).toThrow();
  });

  it("rejects a payload missing the authorization object", () => {
    expect(() => parseX402PaymentHeader(b64({ payload: { signature: SIG } }))).toThrow();
  });

  it("rejects an authorization with a bad address", () => {
    const bad = { payload: { ...valid.payload, authorization: { ...valid.payload.authorization, from: "not-an-address" } } };
    expect(() => parseX402PaymentHeader(b64(bad))).toThrow();
  });

  it("rejects an authorization missing the salt", () => {
    const { salt, ...authNoSalt } = valid.payload.authorization;
    const bad = { payload: { signature: SIG, authorization: authNoSalt } };
    expect(() => parseX402PaymentHeader(b64(bad))).toThrow();
  });
});
