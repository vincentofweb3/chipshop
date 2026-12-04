// GET /.well-known/tapeapi.json (CLAUDE.md §6) -- TAP-11 manifest. Built for
// real from config/deployments; the delivery service pubkey is derived live
// from DELIVERY_X25519_SK when set. `null` fields render as "pending
// deploy" per CLAUDE.md §0.9, never a placeholder.
//
// The TAP-15 MCP tool list here is a forward-declared plan, not a shipped
// MCP server -- that's out of this task's scope (not in the endpoint table
// given to workstream B for Phase 1); it's included so the manifest shape
// is right when the real server/mcp lands in Phase 2.

import { Hono } from "hono";
import { x25519PublicKeyFrom } from "@chipshop/crypto";
import { bytesToHex, hexToBytes, type Hex } from "viem";
import { loadDeployments, renderAddress } from "../lib/deployments.js";

// CLAUDE.md §4: the market's immutable price multiplier table. This is our
// own contract's published constant (not an external protocol fee), so it
// is safe to state here -- unlike TAPEOUT_FEE/deployFee/etc., which must
// always be read live.
export const MULT_TABLE = [1, 2, 3, 5, 8, 12, 20, 40] as const;

export function deliveryPubkeyHex(): string | null {
  const skHex = process.env.DELIVERY_X25519_SK;
  if (skHex) {
    const sk = hexToBytes((skHex.startsWith("0x") ? skHex : `0x${skHex}`) as Hex);
    return bytesToHex(x25519PublicKeyFrom(sk));
  }
  const deployments = loadDeployments();
  return deployments.chipshop.deliveryX25519Pub;
}

export function buildTapeApiManifest(baseUrl: string) {
  const deployments = loadDeployments();
  const pubkey = deliveryPubkeyHex();

  return {
    tap11Version: 1,
    service: {
      name: "ChipShop",
      description: "Independent, not an official TapeOut product. Your shop is a chip.",
      baseUrl,
    },
    chain: {
      chainId: deployments.chainId,
      processor: renderAddress(deployments.chipshop.processor.circuits),
      processorNumber: deployments.chipshop.processor.number,
      templateT1Id: deployments.chipshop.templateT1.id ?? "pending deploy",
      market: renderAddress(deployments.chipshop.market.address),
      usdt0: deployments.usdt0,
    },
    endpoints: {
      searchProducts: `${baseUrl}/x402/products`,
      product: `${baseUrl}/x402/products/:id`,
      relayBuy: `${baseUrl}/api/relay/buy`,
      health: `${baseUrl}/api/health`,
    },
    delivery: {
      x25519Pubkey: pubkey ?? "pending deploy",
    },
    tap15Tools: {
      digest: "pending" as const, // TODO: real digest once server/mcp ships (Phase 2, not in this task's scope)
      tools: [
        { name: "search_products", description: "Search ChipShop listings", args: ["query"] },
        { name: "get_product", description: "Fetch a single product by id", args: ["id"] },
        { name: "quote", description: "Live-quote a license for a product", args: ["productId", "use", "seats"] },
        { name: "buy", description: "Run the x402 purchase flow and return a decrypted file", args: ["productId", "use", "seats"] },
      ],
    },
    tap17PriceTable: {
      multiplier: MULT_TABLE,
      note: "price = basePrice * multiplier[(quoteOutput >> 1) & 7]; basePrice is per-product and set by the seller.",
    },
  };
}

export function wellKnownRoute(baseUrlFromEnv: () => string) {
  const app = new Hono();
  app.get("/.well-known/tapeapi.json", (c) => c.json(buildTapeApiManifest(baseUrlFromEnv())));
  return app;
}
