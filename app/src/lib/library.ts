// Real chain reads + the buyer-side decrypt flow for Library (CLAUDE.md §7
// `#/library`). Receipts are discovered via `Purchased` filtered by the
// indexed `from` (buyer) topic -- paged and cached the same way as
// dashboard.ts. Status is re-read live per receipt since it can change
// after the purchase (escrow -> delivered/refunded).
//
// "Re-download" re-derives the buyer's X25519 secret from a fresh wallet
// signature (CLAUDE.md §5 -- no local key storage), unseals the Delivered
// event's sealedKey with it, reads the ciphertext back from DeWEB, and
// decrypts -- the exact path verify-purchase.mjs already proved correct
// against a real mainnet receipt.

import { parseAbi } from "viem";
import { unseal, decryptFile } from "@chipshop/crypto";
import { withFallbackRpc } from "./chain.js";
import { DEPLOYMENTS } from "./deployments.js";
import { cachedScan, cachedLookup } from "./eventCache.js";
import { fetchProductMeta } from "./product.js";

const MARKET_ABI = parseAbi([
  "event Purchased(uint256 indexed receiptId, uint256 indexed productId, address indexed from, uint8 userInputs, uint8 outputs, uint256 price, bytes32 buyerKey)",
  "event Delivered(uint256 indexed receiptId, bytes sealedKey)",
  "function receipts(uint256 receiptId) view returns (uint256 productId, address buyer, uint8 inputs, uint8 outputs, uint96 paid, uint64 paidAt, uint8 status, bytes32 buyerKey)",
  "function products(uint256 productId) view returns (uint256 shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, bool active, uint32 sales)",
  "function read(address container, string path) view returns (bytes)",
]);

export const STATUS_LABEL = ["unknown", "in escrow", "delivered", "refunded"] as const;

export interface LibraryReceipt {
  receiptId: bigint;
  productId: bigint;
  price: bigint;
  status: number;
  title: string;
}

export async function fetchMyReceipts(buyer: `0x${string}`): Promise<LibraryReceipt[]> {
  const market = DEPLOYMENTS.chipshop.market.address;
  if (!market) throw new Error("ChipShopMarket is not deployed yet");
  const addr = market as `0x${string}`;
  const deployBlock = BigInt(DEPLOYMENTS.chipshop.market.deployBlock ?? 0);

  const purchasedLogs = await withFallbackRpc(async (client) => {
    const latest = await client.getBlockNumber();
    return cachedScan(`myReceipts.${buyer.toLowerCase()}`, deployBlock, latest, async (start0, end0) => {
      const out: { receiptId: bigint; productId: bigint; price: bigint }[] = [];
      for (let start = start0; start <= end0; start += 100n) {
        const end = start + 99n > end0 ? end0 : start + 99n;
        const logs = await client.getContractEvents({
          address: addr,
          abi: MARKET_ABI,
          eventName: "Purchased",
          args: { from: buyer },
          fromBlock: start,
          toBlock: end,
        });
        for (const log of logs) {
          if (log.args.receiptId !== undefined && log.args.productId !== undefined) {
            out.push({ receiptId: log.args.receiptId, productId: log.args.productId, price: log.args.price ?? 0n });
          }
        }
      }
      return out;
    });
  });

  return Promise.all(
    purchasedLogs.map(async ({ receiptId, productId, price }) => {
      const [, , , , , , status] = await withFallbackRpc((client) =>
        client.readContract({ address: addr, abi: MARKET_ABI, functionName: "receipts", args: [receiptId] }),
      );
      const meta = await fetchProductMeta(productId).catch(() => null);
      return { receiptId, productId, price, status, title: meta?.meta || `Product #${productId}` };
    }),
  );
}

/** Unseals, decrypts and returns the plaintext bytes + its filename hint for a delivered receipt. */
export async function decryptReceipt(
  receiptId: bigint,
  buyerSecretKey: Uint8Array,
): Promise<{ plaintext: Uint8Array; filename: string }> {
  const market = DEPLOYMENTS.chipshop.market.address as `0x${string}`;
  const registry = DEPLOYMENTS.tapeout.siteRegistry as `0x${string}`;
  const deployBlock = BigInt(DEPLOYMENTS.chipshop.market.deployBlock ?? 0);

  const receipt = await withFallbackRpc((client) =>
    client.readContract({ address: market, abi: MARKET_ABI, functionName: "receipts", args: [receiptId] }),
  );
  const [productId, , , , , , status] = receipt;
  if (status !== 2) throw new Error(`receipt #${receiptId} is not delivered yet (status: ${STATUS_LABEL[status] ?? status})`);

  const sealedKey = await cachedLookup(`delivered.${receiptId}`, () =>
    withFallbackRpc(async (client) => {
      const latest = await client.getBlockNumber();
      for (let start = deployBlock; start <= latest; start += 100n) {
        const end = start + 99n > latest ? latest : start + 99n;
        const logs = await client.getContractEvents({
          address: market,
          abi: MARKET_ABI,
          eventName: "Delivered",
          args: { receiptId },
          fromBlock: start,
          toBlock: end,
        });
        if (logs.length) return logs[logs.length - 1]!.args.sealedKey ?? null;
      }
      return null;
    }),
  );
  if (!sealedKey) throw new Error(`no Delivered event found for receipt #${receiptId}`);

  const hexToBytes = (hex: string) => {
    const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    return out;
  };

  const K = unseal(buyerSecretKey, hexToBytes(sealedKey));

  const meta = await fetchProductMeta(productId);
  if (!meta?.cipherRef) throw new Error(`no cipherRef found for product #${productId}`);
  const [, containerAndPath] = meta.cipherRef.split(":");
  const [container, ...pathParts] = containerAndPath.split("/");
  const path = pathParts.join("/");

  const ciphertextHex = await withFallbackRpc((client) =>
    client.readContract({ address: registry, abi: MARKET_ABI, functionName: "read", args: [container as `0x${string}`, path] }),
  );
  const ciphertext = hexToBytes(ciphertextHex);

  const { plaintext } = decryptFile(ciphertext, K);
  return { plaintext, filename: path.split("/").pop() || `receipt-${receiptId}.bin` };
}

export function formatUsd0(units: bigint): string {
  return (Number(units) / 1e6).toFixed(2);
}
