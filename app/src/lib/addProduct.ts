// The real "Add a product" flow (CLAUDE.md §2/§7 Dashboard drawer): drop a
// file, it's encrypted in the browser, the ciphertext goes to DeWEB (via
// the server, which pays the storage gas itself), and the seller's own
// wallet lists it on chain -- this one step isn't sponsored, so it needs a
// little OKB in the seller's wallet, unlike minting a shop.

import { encodeFunctionData, decodeEventLog, parseAbi } from "viem";
import { encryptFile, seal } from "@chipshop/crypto";
import { withFallbackRpc } from "./chain.js";
import { DEPLOYMENTS } from "./deployments.js";
import type { WalletState } from "./wallet.js";

const API_BASE = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE ?? "http://localhost:8787";

const MARKET_ABI = parseAbi([
  "function listProduct(uint256 shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, string cipherRef, bytes sealedKeyForService, string meta) returns (uint256 productId)",
  "event ProductListed(uint256 indexed productId, uint256 indexed shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, string cipherRef, bytes sealedKeyForService, string meta)",
]);

export type AddProductStep = "encrypting" | "uploading" | "sealing" | "listing" | "done";

export interface AddProductResult {
  productId: bigint;
  txHash: `0x${string}`;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export async function addProduct(
  wallet: Pick<WalletState, "address" | "sendTransaction">,
  shopId: bigint,
  file: File,
  basePriceUsd0: number,
  title: string,
  onStep: (step: AddProductStep) => void,
): Promise<AddProductResult> {
  if (!wallet.address) throw new Error("Connect a wallet first.");
  const market = DEPLOYMENTS.chipshop.market.address as `0x${string}` | null;
  if (!market) throw new Error("ChipShopMarket is not deployed yet.");
  const deliveryPub = DEPLOYMENTS.chipshop.deliveryX25519Pub;
  if (!deliveryPub) throw new Error("No delivery service pubkey configured yet.");

  onStep("encrypting");
  const plaintext = new Uint8Array(await file.arrayBuffer());
  const { ciphertext, key, plainSha256, cipherSha256 } = encryptFile(plaintext);

  onStep("uploading");
  const uploadRes = await fetch(`${API_BASE}/api/upload`, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "X-Cipher-Sha256": cipherSha256,
      "X-Seller-Address": wallet.address,
    },
    body: new Blob([new Uint8Array(ciphertext)]),
  });
  if (!uploadRes.ok) {
    const body = await uploadRes.json().catch(() => ({}));
    throw new Error(`upload failed (${uploadRes.status}): ${body.message ?? uploadRes.statusText}`);
  }
  const { cipherRef } = (await uploadRes.json()) as { cipherRef: string };

  onStep("sealing");
  const sealedKeyForService = seal(hexToBytes(deliveryPub), key);
  const sealedKeyHex = `0x${Array.from(sealedKeyForService).map((b) => b.toString(16).padStart(2, "0")).join("")}` as `0x${string}`;

  onStep("listing");
  const basePrice = BigInt(Math.round(basePriceUsd0 * 1e6));
  const data = encodeFunctionData({
    abi: MARKET_ABI,
    functionName: "listProduct",
    args: [shopId, basePrice, plainSha256 as `0x${string}`, cipherSha256 as `0x${string}`, cipherRef, sealedKeyHex, title],
  });
  const txHash = (await wallet.sendTransaction({ to: market, data })) as `0x${string}`;

  const productId = await withFallbackRpc(async (client) => {
    const receipt = await client.waitForTransactionReceipt({ hash: txHash });
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== market.toLowerCase()) continue;
      try {
        const decoded = decodeEventLog({ abi: MARKET_ABI, data: log.data, topics: log.topics, eventName: "ProductListed" });
        return decoded.args.productId;
      } catch {
        continue;
      }
    }
    throw new Error("ProductListed event not found in the listing transaction.");
  });

  onStep("done");
  return { productId, txHash };
}
