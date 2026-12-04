#!/usr/bin/env node
// Reads a listed product's ciphertext back from DeWEB, unseals its content
// key with DELIVERY_X25519_SK (exactly what the delivery worker does), and
// decrypts it -- proving the full upload/list/read/unseal/decrypt round
// trip against a real file.
//
//   node scripts/verify-product.mjs <productId> <originalFilePath>

import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { createPublicClient, http, parseAbi } from "viem";
import { unseal, decryptFile, sha256Hex } from "@chipshop/crypto";
import { loadDeployments, REPO_ROOT } from "./lib/config.mjs";

dotenv.config({ path: path.join(REPO_ROOT, ".env") });

const MARKET_ABI = parseAbi([
  "function products(uint256 productId) view returns (uint256 shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, bool active, uint32 sales)",
  "event ProductListed(uint256 indexed productId, uint256 indexed shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, string cipherRef, bytes sealedKeyForService, string meta)",
]);
const REGISTRY_ABI = parseAbi(["function read(address container, string path) view returns (bytes)"]);

function hexToBytes(hex) {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function main() {
  const [productIdArg, originalPathArg, fromBlockArg] = process.argv.slice(2);
  if (!productIdArg) {
    console.error("usage: node scripts/verify-product.mjs <productId> [originalFilePath] [fromBlock]");
    process.exit(1);
  }
  const deployments = loadDeployments();
  const client = createPublicClient({ transport: http(process.env.RPC_URL || "https://rpc.xlayer.tech") });

  const product = await client.readContract({
    address: deployments.chipshop.market.address,
    abi: MARKET_ABI,
    functionName: "products",
    args: [BigInt(productIdArg)],
  });
  console.log("product:", { shopId: product[0].toString(), basePrice: product[1].toString(), active: product[4] });

  const logs = await client.getLogs({
    address: deployments.chipshop.market.address,
    event: MARKET_ABI[1],
    args: { productId: BigInt(productIdArg) },
    fromBlock: fromBlockArg ? BigInt(fromBlockArg) : "earliest",
    toBlock: fromBlockArg ? BigInt(fromBlockArg) + 100n : "latest",
  });
  if (!logs.length) throw new Error(`no ProductListed log for product ${productIdArg}`);
  const { cipherRef, sealedKeyForService } = logs[0].args;
  console.log("cipherRef:", cipherRef);

  const [, containerAndPath] = cipherRef.split(":");
  const [container, ...pathParts] = containerAndPath.split("/");
  const filePath = pathParts.join("/");

  const ciphertextHex = await client.readContract({
    address: deployments.tapeout.siteRegistry,
    abi: REGISTRY_ABI,
    functionName: "read",
    args: [container, filePath],
  });
  const ciphertext = hexToBytes(ciphertextHex);
  console.log(`read ${ciphertext.length} bytes from ${container}/${filePath}`);

  const deliverySk = hexToBytes(process.env.DELIVERY_X25519_SK);
  const K = unseal(deliverySk, hexToBytes(sealedKeyForService));
  console.log(`unsealed content key: ${K.length} bytes`);

  const { plaintext, plainSha256 } = decryptFile(ciphertext, K);
  console.log(`decrypted: ${plaintext.length} bytes, plainSha256 ${plainSha256}`);
  console.log(`matches on-chain plainSha256: ${plainSha256 === product[2]}`);

  if (originalPathArg) {
    const original = fs.readFileSync(path.resolve(originalPathArg));
    const same = Buffer.compare(Buffer.from(plaintext), original) === 0;
    console.log(`matches original file byte-for-byte: ${same}`);
    if (!same) process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(`error: ${e.message}`);
  process.exit(1);
});
