// The 4 MCP tools from CLAUDE.md §6: search_products, get_product, quote,
// buy. Reads go straight to the chain (same ABI the rest of the server
// uses); `buy` drives the real x402Client round trip.

import { publicClient, parseAddress } from "../src/lib/chain.js";
import { loadDeployments } from "../src/lib/deployments.js";
import { getProductListing } from "../src/lib/purchaseFlow.js";
import { chipShopMarketAbi, packUserInputs } from "../src/abi/market.js";
import { agentBuy, type AgentBuyResult } from "./x402Client.js";

function market() {
  const deployments = loadDeployments();
  return { address: parseAddress(deployments.chipshop.market.address, "chipshop.market.address"), deployBlock: BigInt(deployments.chipshop.market.deployBlock ?? 0) };
}

export interface ProductSummary {
  productId: string;
  shopId: string;
  basePrice: string;
  active: boolean;
  sales: number;
  title: string;
}

async function loadProduct(id: bigint, m: ReturnType<typeof market>): Promise<ProductSummary | null> {
  const [shopId, basePrice, , , active, sales] = await publicClient.readContract({
    address: m.address,
    abi: chipShopMarketAbi,
    functionName: "products",
    args: [id],
  });
  if (shopId === 0n) return null; // unlisted productId slot
  const listing = await getProductListing(m.address, id, m.deployBlock).catch(() => null);
  return {
    productId: id.toString(),
    shopId: shopId.toString(),
    basePrice: basePrice.toString(),
    active,
    sales,
    title: listing?.meta || `Product #${id}`,
  };
}

/** Lists every product whose title contains `query` (case-insensitive); empty query returns everything. */
export async function searchProducts(query: string): Promise<ProductSummary[]> {
  const m = market();
  const nextId = await publicClient.readContract({ address: m.address, abi: chipShopMarketAbi, functionName: "nextProductId" });
  const ids = Array.from({ length: Number(nextId) - 1 }, (_, i) => BigInt(i + 1));
  const products = await Promise.all(ids.map((id) => loadProduct(id, m)));
  const needle = query.trim().toLowerCase();
  return products.filter((p): p is ProductSummary => p !== null && p.active && (!needle || p.title.toLowerCase().includes(needle)));
}

export async function getProduct(id: bigint): Promise<ProductSummary> {
  const m = market();
  const product = await loadProduct(id, m);
  if (!product) throw new Error(`no product #${id}`);
  return product;
}

export interface QuoteResult {
  allowed: boolean;
  price: string;
  outputs: number;
}

/** Agents are always A=1 here -- this tool is for AI-agent buyers specifically. */
export async function quote(productId: bigint, use: 0 | 1 | 2 | 3, seats: 0 | 1 | 2 | 3): Promise<QuoteResult> {
  const m = market();
  const userInputs = packUserInputs(use, true, seats);
  const [allowed, price, outputs] = await publicClient.readContract({
    address: m.address,
    abi: chipShopMarketAbi,
    functionName: "quote",
    args: [productId, userInputs],
  });
  return { allowed, price: price.toString(), outputs };
}

export async function buy(productId: bigint, use: 0 | 1 | 2 | 3, seats: 0 | 1 | 2 | 3): Promise<AgentBuyResult> {
  return agentBuy(productId, use, seats);
}
