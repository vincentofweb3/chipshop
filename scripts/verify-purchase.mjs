#!/usr/bin/env node
// The buyer's side of the loop: re-derive the buyer's X25519 secret key from
// the same wallet signature (deterministic -- no local storage needed),
// fetch the Delivered event's sealedKey, unseal it with the buyer's own
// secret key (not the delivery service's), decrypt, and diff against the
// original file.
//
//   node scripts/verify-purchase.mjs <receiptId> <buyerWalletEnvVarName> <originalFilePath>

import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { createWalletClient, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { getBlockNumber, getContractEvents } from "viem/actions";
import { deriveBuyerKey, buyerKeySignMessage, unseal, decryptFile } from "@chipshop/crypto";
import { loadDeployments, REPO_ROOT } from "./lib/config.mjs";
import { makeClient } from "./lib/deweb.mjs";

dotenv.config({ path: path.join(REPO_ROOT, ".env") });

const MARKET_ABI = parseAbi([
  "event Delivered(uint256 indexed receiptId, bytes sealedKey)",
  "function receipts(uint256 receiptId) view returns (uint256 productId, address buyer, uint8 inputs, uint8 outputs, uint96 paid, uint64 paidAt, uint8 status, bytes32 buyerKey)",
]);

function hexToBytes(hex) {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function main() {
  const [receiptIdArg, pkEnvVar, originalPathArg] = process.argv.slice(2);
  if (!receiptIdArg || !pkEnvVar) {
    console.error("usage: node scripts/verify-purchase.mjs <receiptId> <buyerWalletEnvVarName> [originalFilePath]");
    process.exit(1);
  }
  const deployments = loadDeployments();
  const market = deployments.chipshop.market.address;
  const rpc = process.env.RPC_URL || "https://rpc.xlayer.tech";
  const publicClient = makeClient(rpc);

  const pk = process.env[pkEnvVar];
  const account = privateKeyToAccount(pk.trim());
  const walletClient = createWalletClient({ account, transport: http(rpc) });

  const message = buyerKeySignMessage(account.address);
  const signature = await walletClient.signMessage({ account, message });
  const { sk, buyerKey } = deriveBuyerKey(signature);
  console.log(`buyer: ${account.address}`);
  console.log(`re-derived buyerKey: 0x${Buffer.from(buyerKey).toString("hex")}`);

  const deployBlock = BigInt(deployments.chipshop.market.deployBlock ?? 0);
  const latest = await getBlockNumber(publicClient);
  let sealedKey;
  for (let start = deployBlock; start <= latest && !sealedKey; start += 100n) {
    const end = start + 99n > latest ? latest : start + 99n;
    const logs = await getContractEvents(publicClient, {
      address: market,
      abi: MARKET_ABI,
      eventName: "Delivered",
      args: { receiptId: BigInt(receiptIdArg) },
      fromBlock: start,
      toBlock: end,
    });
    if (logs.length) sealedKey = logs[0].args.sealedKey;
  }
  if (!sealedKey) throw new Error(`no Delivered event found for receipt ${receiptIdArg}`);
  console.log(`found Delivered event, sealedKey ${sealedKey.length / 2 - 1} bytes`);

  const K = unseal(sk, hexToBytes(sealedKey));
  console.log(`unsealed content key with the BUYER's own secret (${K.length} bytes)`);

  // Re-fetch the ciphertext the same way the app would: via the product's cipherRef.
  const receipt = await import("viem/actions").then(({ readContract }) =>
    readContract(publicClient, { address: market, abi: MARKET_ABI, functionName: "receipts", args: [BigInt(receiptIdArg)] }),
  );
  const productId = receipt[0];
  const PRODUCTS_ABI = parseAbi([
    "event ProductListed(uint256 indexed productId, uint256 indexed shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, string cipherRef, bytes sealedKeyForService, string meta)",
    "function read(address container, string path) view returns (bytes)",
  ]);
  let cipherRef;
  for (let start = deployBlock; start <= latest && !cipherRef; start += 100n) {
    const end = start + 99n > latest ? latest : start + 99n;
    const logs = await getContractEvents(publicClient, {
      address: market,
      abi: PRODUCTS_ABI,
      eventName: "ProductListed",
      args: { productId },
      fromBlock: start,
      toBlock: end,
    });
    if (logs.length) cipherRef = logs[logs.length - 1].args.cipherRef;
  }
  const [, containerAndPath] = cipherRef.split(":");
  const [container, ...pathParts] = containerAndPath.split("/");
  const filePath = pathParts.join("/");
  const { readContract } = await import("viem/actions");
  const ciphertextHex = await readContract(publicClient, {
    address: deployments.tapeout.siteRegistry,
    abi: PRODUCTS_ABI,
    functionName: "read",
    args: [container, filePath],
  });
  const ciphertext = hexToBytes(ciphertextHex);

  const { plaintext, plainSha256 } = decryptFile(ciphertext, K);
  console.log(`decrypted ${plaintext.length} bytes, plainSha256 ${plainSha256}`);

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
