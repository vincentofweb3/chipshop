import { describe, expect, it } from "vitest";
import { generateX25519KeyPair } from "@chipshop/crypto";
import { bytesToHex } from "viem";
import { buildTapeApiManifest, deliveryPubkeyHex, MULT_TABLE } from "../src/routes/wellKnown.js";

describe("buildTapeApiManifest", () => {
  it("renders null deployment fields as 'pending deploy', never a placeholder address", () => {
    const manifest = buildTapeApiManifest("https://chipshop.example");
    // As of Phase 1 kickoff, market/templateT1/hq are null in deployments/xlayer.json.
    expect(manifest.chain.market).toBe("pending deploy");
    expect(manifest.chain.templateT1Id).toBe("pending deploy");
  });

  it("includes the immutable multiplier table from CLAUDE.md §4", () => {
    const manifest = buildTapeApiManifest("https://chipshop.example");
    expect(manifest.tap17PriceTable.multiplier).toEqual(MULT_TABLE);
    expect(MULT_TABLE).toEqual([1, 2, 3, 5, 8, 12, 20, 40]);
  });

  it("lists the planned MCP tools (forward-declared, not a shipped MCP server)", () => {
    const manifest = buildTapeApiManifest("https://chipshop.example");
    const names = manifest.tap15Tools.tools.map((t) => t.name);
    expect(names).toEqual(["search_products", "get_product", "quote", "buy"]);
  });
});

describe("deliveryPubkeyHex", () => {
  it("derives the pubkey live from DELIVERY_X25519_SK when set, matching @chipshop/crypto", () => {
    const { secretKey, publicKey } = generateX25519KeyPair();
    const prevEnv = process.env.DELIVERY_X25519_SK;
    process.env.DELIVERY_X25519_SK = bytesToHex(secretKey);
    try {
      expect(deliveryPubkeyHex()).toBe(bytesToHex(publicKey));
    } finally {
      if (prevEnv === undefined) delete process.env.DELIVERY_X25519_SK;
      else process.env.DELIVERY_X25519_SK = prevEnv;
    }
  });

  it("falls back to deployments.chipshop.deliveryX25519Pub (null -> null) when env is unset", () => {
    const prevEnv = process.env.DELIVERY_X25519_SK;
    delete process.env.DELIVERY_X25519_SK;
    try {
      // deployments/xlayer.json has deliveryX25519Pub: null as of Phase 1 kickoff.
      expect(deliveryPubkeyHex()).toBeNull();
    } finally {
      if (prevEnv !== undefined) process.env.DELIVERY_X25519_SK = prevEnv;
    }
  });
});
