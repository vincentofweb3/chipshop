// The MCP server itself (CLAUDE.md §6): 4 tools -- search_products,
// get_product, quote, buy -- shared by both transports (stdio for desktop
// MCP clients, streamable HTTP at /mcp for everyone else).

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { buy, getProduct, quote, searchProducts } from "./tools.js";

function text(obj: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(obj, null, 2) }] };
}

function errorText(err: unknown) {
  return { content: [{ type: "text" as const, text: err instanceof Error ? err.message : String(err) }], isError: true };
}

const USE = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
const SEATS = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);

export function createMcpServer(): McpServer {
  const server = new McpServer({ name: "chipshop", version: "0.1.0" });

  server.registerTool(
    "search_products",
    {
      title: "Search ChipShop products",
      description: "Search active ChipShop listings by title. Pass an empty query to list everything.",
      inputSchema: { query: z.string().default("") },
    },
    async ({ query }) => {
      try {
        return text(await searchProducts(query));
      } catch (err) {
        return errorText(err);
      }
    },
  );

  server.registerTool(
    "get_product",
    {
      title: "Get a ChipShop product",
      description: "Fetch a single product by id.",
      inputSchema: { id: z.coerce.number().int().positive() },
    },
    async ({ id }) => {
      try {
        return text(await getProduct(BigInt(id)));
      } catch (err) {
        return errorText(err);
      }
    },
  );

  server.registerTool(
    "quote",
    {
      title: "Quote a license",
      description:
        "Live-quote a license for a product, computed on chain by the shop's circuit. use: 0=personal 1=commercial 2=AI-training 3=redistribution. seats: 0=1 1=<=5 2=<=25 3=unlimited. Agent buyers are never allowed use=0 (personal).",
      inputSchema: { productId: z.coerce.number().int().positive(), use: USE, seats: SEATS },
    },
    async ({ productId, use, seats }) => {
      try {
        return text(await quote(BigInt(productId), use, seats));
      } catch (err) {
        return errorText(err);
      }
    },
  );

  server.registerTool(
    "buy",
    {
      title: "Buy a license",
      description:
        "Runs the real x402 purchase flow for this product/license using this server's own agent wallet (AGENT_PK): signs a gasless USD0 payment, settles on chain, and decrypts the file locally. Returns the local file path -- this spends real funds on X Layer mainnet.",
      inputSchema: { productId: z.coerce.number().int().positive(), use: USE, seats: SEATS },
    },
    async ({ productId, use, seats }) => {
      try {
        return text(await buy(BigInt(productId), use, seats));
      } catch (err) {
        return errorText(err);
      }
    },
  );

  return server;
}
