// Public verifier (CLAUDE.md §7 `#/verify/:receiptId`): reads the receipt and
// product from ChipShopMarket, then re-runs `eval()` live on the shop's own
// circuit and compares it with what the receipt recorded. This works from a
// read-only RPC with no wallet -- the whole point is that anyone can re-check
// a receipt forever, even if chipshop.xyz itself disappears.

import { parseAbi } from "viem";
import { withFallbackRpc } from "./chain.js";
import { DEPLOYMENTS } from "./deployments.js";

const MARKET_ABI = parseAbi([
  "function receipts(uint256 receiptId) view returns (uint256 productId, address buyer, uint8 inputs, uint8 outputs, uint96 paid, uint64 paidAt, uint8 status, bytes32 buyerKey)",
  "function products(uint256 productId) view returns (uint256 shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, bool active, uint32 sales)",
  "function shops(uint256 shopId) view returns (bool registered, uint8 policy)",
]);

const PROCESSOR_ABI = parseAbi(["function eval(uint256 id, bytes inputs) view returns (bytes)"]);

export const STATUS_LABEL = ["unknown", "in escrow", "delivered", "refunded"] as const;

export interface VerifiedReceipt {
  receiptId: bigint;
  productId: bigint;
  shopId: bigint;
  buyer: `0x${string}`;
  inputs: number;
  recordedOutputs: number;
  liveOutputs: number;
  matches: boolean;
  paid: bigint;
  paidAt: bigint;
  status: number;
  basePrice: bigint;
  active: boolean;
  rights: {
    allowed: boolean;
    multCode: number;
    commercial: boolean;
    aiTraining: boolean;
    redistribute: boolean;
    attribution: boolean;
  };
}

function decodeRights(out: number) {
  return {
    allowed: (out & 1) === 1,
    multCode: (out >> 1) & 0b111,
    commercial: ((out >> 4) & 1) === 1,
    aiTraining: ((out >> 5) & 1) === 1,
    redistribute: ((out >> 6) & 1) === 1,
    attribution: ((out >> 7) & 1) === 1,
  };
}

export async function verifyReceipt(receiptId: bigint): Promise<VerifiedReceipt> {
  const market = DEPLOYMENTS.chipshop.market.address;
  if (!market) throw new Error("ChipShopMarket is not deployed yet");
  const processor = DEPLOYMENTS.chipshop.processor.circuits as `0x${string}`;

  const receipt = await withFallbackRpc((client) =>
    client.readContract({ address: market as `0x${string}`, abi: MARKET_ABI, functionName: "receipts", args: [receiptId] }),
  );
  const [productId, buyer, inputs, recordedOutputs, paid, paidAt, status] = receipt;
  if (buyer === "0x0000000000000000000000000000000000000000") {
    throw new Error(`no receipt #${receiptId}`);
  }

  const product = await withFallbackRpc((client) =>
    client.readContract({ address: market as `0x${string}`, abi: MARKET_ABI, functionName: "products", args: [productId] }),
  );
  const [shopId, basePrice, , , active] = product;

  // The live re-check: call eval() directly on the processor, right now, the
  // same way ChipShopMarket.quote() does, and compare with what's recorded.
  const inputHex = `0x${inputs.toString(16).padStart(2, "0")}` as `0x${string}`;
  const liveResultHex = await withFallbackRpc((client) =>
    client.readContract({
      address: processor,
      abi: PROCESSOR_ABI,
      functionName: "eval",
      args: [shopId, inputHex],
    }),
  );
  const liveOutputs = liveResultHex.length >= 4 ? parseInt(liveResultHex.slice(2, 4), 16) : 0;

  return {
    receiptId,
    productId,
    shopId,
    buyer,
    inputs,
    recordedOutputs,
    liveOutputs,
    matches: liveOutputs === recordedOutputs,
    paid,
    paidAt,
    status,
    basePrice,
    active,
    rights: decodeRights(liveOutputs),
  };
}

export function formatUsd0(units: bigint): string {
  return (Number(units) / 1e6).toFixed(2);
}
