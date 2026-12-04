import { afterEach, describe, expect, it, vi } from "vitest";
import { generateX25519KeyPair } from "@chipshop/crypto";
import { bytesToHex } from "viem";
import * as deploymentsModule from "../src/lib/deployments.js";
import { buildTapeApiManifest, deliveryPubkeyHex, MULT_TABLE } from "../src/routes/wellKnown.js";

// These deployment fields genuinely go from null -> a real value as Phase 1
// progresses (deployments/xlayer.json is live project state, not a fixture),
// so the manifest's "pending deploy" rendering is tested against a mocked
// loadDeployments() rather than the real file's current contents.
function mockDeployments(overrides: { market?: string | null; templateT1Id?: string | null; deliveryX25519Pub?: string | null }) {
  return vi.spyOn(deploymentsModule, "loadDeployments").mockReturnValue({
    chainId: 196,
    explorer: "https://www.oklink.com/xlayer",
    usdt0: "0x779Ded0c9e1022225f8E0630b35a9b54bE713736",
    tapeout: {
      factory: "0x1f09DAeFA827f02CBb40967cc91b259763760761",
      opener: "0x536adD8F30f03b69f6fbF29d425A816A0dC50106",
      siteRegistry: "0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6",
      domainBinding: "0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9",
      tapeSendHub: "0xe61A9C7213a6Aa616C246a2B569e555B417b25ee",
    },
    chipshop: {
      processor: { circuits: "0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355", transistors: "0x8e71FC45ff47E5a7bA1ad2960793ebAdD2739D9e", number: 272, name: "OrderGuard", tx: null },
      templateT1: { id: overrides.templateT1Id ?? null, gateCount: null, netlistSha256: null, tx: null },
      hq: { id: null, container: null, dewebName: null, gatewayUrl: null, tx: null },
      market: { address: overrides.market ?? null, deployBlock: null, verifiedOnOklink: false, tx: null },
      treasury: null,
      deliveryX25519Pub: overrides.deliveryX25519Pub ?? null,
    },
    exampleShops: [],
    decisions: { paymentPath: "eip3009-receive", storagePath: null, refOnlyNetlistAccepted: true },
    wallets: {},
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("buildTapeApiManifest", () => {
  it("renders null deployment fields as 'pending deploy', never a placeholder address", () => {
    mockDeployments({ market: null, templateT1Id: null });
    const manifest = buildTapeApiManifest("https://chipshop.example");
    expect(manifest.chain.market).toBe("pending deploy");
    expect(manifest.chain.templateT1Id).toBe("pending deploy");
  });

  it("renders real deployment fields once they're set, not 'pending deploy'", () => {
    mockDeployments({ market: "0x988441AE56e5A66cFDAc660dd60d8AB6b1A78DaC", templateT1Id: "33" });
    const manifest = buildTapeApiManifest("https://chipshop.example");
    expect(manifest.chain.market).toBe("0x988441AE56e5A66cFDAc660dd60d8AB6b1A78DaC");
    expect(manifest.chain.templateT1Id).toBe("33");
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

  it("falls back to deployments.chipshop.deliveryX25519Pub when env is unset", () => {
    const prevEnv = process.env.DELIVERY_X25519_SK;
    delete process.env.DELIVERY_X25519_SK;
    try {
      mockDeployments({ deliveryX25519Pub: null });
      expect(deliveryPubkeyHex()).toBeNull();

      mockDeployments({ deliveryX25519Pub: "0x4d7252da8a4290287dc645bfafa5a867895b6e511cfd64871d4465cebc0a2d75" });
      expect(deliveryPubkeyHex()).toBe("0x4d7252da8a4290287dc645bfafa5a867895b6e511cfd64871d4465cebc0a2d75");
    } finally {
      if (prevEnv !== undefined) process.env.DELIVERY_X25519_SK = prevEnv;
    }
  });
});
