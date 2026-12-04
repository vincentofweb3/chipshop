#!/usr/bin/env node
// Runs the delivery worker's core logic directly, once, for one receipt:
// find the ProductListed log's sealedKeyForService, unseal it with
// DELIVERY_X25519_SK, reseal it to the receipt's buyerKey, call deliver().
// Same logic as server/src/delivery/worker.ts -- a direct script so we don't
// have to wait on the live server's slow first-time log catch-up.
//
//   node scripts/deliver-product.mjs <receiptId>

import dotenv from "dotenv";
import path from "node:path";
import { createWalletClient, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { getBlockNumber, getContractEvents, readContract, sendTransaction, waitForTransactionReceipt } from "viem/actions";
import { seal, unseal } from "@chipshop/crypto";
import { loadDeployments, REPO_ROOT } from "./lib/config.mjs";
import { makeClient } from "./lib/deweb.mjs";

dotenv.config({ path: path.join(REPO_ROOT, ".env") });

const MARKET_ABI = parseAbi([
  "function receipts(uint256 receiptId) view returns (uint256 productId, address buyer, uint8 inputs, uint8 outputs, uint96 paid, uint64 paidAt, uint8 status, bytes32 buyerKey)",
  "function deliver(uint256 receiptId, bytes sealedKey)",
  "event ProductListed(uint256 indexed productId, uint256 indexed shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, string cipherRef, bytes sealedKeyForService, string meta)",
]);

function hexToBytes(hex) {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}
const toHex = (b) => `0x${Buffer.from(b).toString("hex")}`;

async function main() {
  const [receiptIdArg] = process.argv.slice(2);
  if (!receiptIdArg) {
    console.error("usage: node scripts/deliver-product.mjs <receiptId>");
    process.exit(1);
  }
  const deployments = loadDeployments();
  const market = deployments.chipshop.market.address;
  const rpc = process.env.RPC_URL || "https://rpc.xlayer.tech";
  const publicClient = makeClient(rpc);

  const receipt = await readContract(publicClient, {
    address: market,
    abi: MARKET_ABI,
    functionName: "receipts",
    args: [BigInt(receiptIdArg)],
  });
  const [productId, buyer, , , paid, , status, buyerKey] = receipt;
  console.log(`receipt ${receiptIdArg}: productId=${productId} buyer=${buyer} paid=${paid} status=${status}`);
  if (Number(status) !== 1) throw new Error(`receipt status is ${status}, expected 1 (escrow) -- already delivered/refunded?`);

  const deployBlock = BigInt(deployments.chipshop.market.deployBlock ?? 0);
  const latest = await getBlockNumber(publicClient);
  let sealedKeyForService;
  for (let start = deployBlock; start <= latest && !sealedKeyForService; start += 100n) {
    const end = start + 99n > latest ? latest : start + 99n;
    const logs = await getContractEvents(publicClient, {
      address: market,
      abi: MARKET_ABI,
      eventName: "ProductListed",
      args: { productId },
      fromBlock: start,
      toBlock: end,
    });
    if (logs.length) sealedKeyForService = logs[logs.length - 1].args.sealedKeyForService;
  }
  if (!sealedKeyForService) throw new Error(`no ProductListed log found for product ${productId}`);

  const deliverySk = hexToBytes(process.env.DELIVERY_X25519_SK);
  const K = unseal(deliverySk, hexToBytes(sealedKeyForService));
  console.log(`unsealed content key (${K.length} bytes)`);

  const resealed = seal(hexToBytes(buyerKey), K);
  console.log(`resealed to buyerKey ${buyerKey} (${resealed.length} bytes)`);

  const pk = process.env.DELIVERY_PK;
  if (!pk || !pk.trim().startsWith("0x")) throw new Error("DELIVERY_PK is not set in .env");
  const account = privateKeyToAccount(pk.trim());
  const walletClient = createWalletClient({ account, transport: http(rpc) });

  const { encodeFunctionData } = await import("viem");
  const hash = await sendTransaction(walletClient, {
    account,
    to: market,
    data: encodeFunctionData({ abi: MARKET_ABI, functionName: "deliver", args: [BigInt(receiptIdArg), toHex(resealed)] }),
  });
  const rc = await waitForTransactionReceipt(publicClient, { hash });
  if (rc.status !== "success") throw new Error(`deliver reverted: ${hash}`);
  console.log(`\ndelivered. tx: ${hash}`);
}

main().catch((e) => {
  console.error(`error: ${e.message}`);
  process.exit(1);
});
