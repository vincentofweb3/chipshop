#!/usr/bin/env node
// Lists one real product on ChipShopMarket: encrypts a file, seals its content
// key to the delivery service's X25519 pubkey, uploads the ciphertext to the
// HQ container via the DeWEB fallback (spike S3's decision), then calls
// listProduct. Real mainnet transactions -- signed by DEPLOYER_PK (the shop
// owner), via the keystore account set up for this project (see
// docs/MAINNET_PLAYBOOK.md's "Signing note").
//
//   node scripts/list-product.mjs <shopId> <filePath> <basePriceUsd0> <meta>
//
// basePriceUsd0 is a decimal string in USD0 (6 decimals), e.g. "0.10".

import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { createWalletClient, encodeFunctionData, http, parseAbi, parseUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sendTransaction, waitForTransactionReceipt } from "viem/actions";
import { encryptFile, seal, x25519PublicKeyFrom, sha256Hex } from "@chipshop/crypto";
import { loadDeployments, REPO_ROOT } from "./lib/config.mjs";
import { chunkRanges, CHUNK_BYTES } from "./lib/dist.mjs";
import { ABI as DEWEB_ABI, makeClient } from "./lib/deweb.mjs";

dotenv.config({ path: path.join(REPO_ROOT, ".env") });

const MARKET_ABI = parseAbi([
  "function listProduct(uint256 shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, string cipherRef, bytes sealedKeyForService, string meta) returns (uint256 productId)",
  "event ProductListed(uint256 indexed productId, uint256 indexed shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, string cipherRef, bytes sealedKeyForService, string meta)",
]);

function hexToBytes(hex) {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}
const toHex = (b) => `0x${Buffer.from(b).toString("hex")}`;

async function sendAndWait(walletClient, publicClient, account, tx, label) {
  console.log(`  ${label}`);
  const hash = await sendTransaction(walletClient, { account, to: tx.to, data: tx.data, value: tx.value ?? 0n });
  const receipt = await waitForTransactionReceipt(publicClient, { hash });
  if (receipt.status !== "success") throw new Error(`${label} reverted: ${hash}`);
  console.log(`    ${hash}`);
  return { hash, receipt };
}

async function main() {
  const [shopIdArg, filePathArg, priceArg, metaArg] = process.argv.slice(2);
  if (!shopIdArg || !filePathArg || !priceArg) {
    console.error("usage: node scripts/list-product.mjs <shopId> <filePath> <basePriceUsd0> [meta]");
    process.exit(1);
  }

  const deployments = loadDeployments();
  const market = deployments.chipshop.market.address;
  if (!market) throw new Error("deployments/xlayer.json: chipshop.market.address is not set yet");
  const container = deployments.chipshop.hq.container;
  if (!container) throw new Error("deployments/xlayer.json: chipshop.hq.container is not set yet");
  const registry = deployments.tapeout.siteRegistry;

  const deliverySk = process.env.DELIVERY_X25519_SK;
  if (!deliverySk) throw new Error("DELIVERY_X25519_SK is not set in .env");
  const deliveryPub = x25519PublicKeyFrom(hexToBytes(deliverySk));

  const pk = process.env.DEPLOYER_PK;
  if (!pk || !pk.trim().startsWith("0x")) throw new Error("DEPLOYER_PK is not set in .env");
  const account = privateKeyToAccount(pk.trim());
  const rpc = process.env.RPC_URL || "https://rpc.xlayer.tech";
  const walletClient = createWalletClient({ account, transport: http(rpc) });
  const publicClient = makeClient(rpc);

  const plaintext = fs.readFileSync(path.resolve(filePathArg));
  const { ciphertext, key, plainSha256, cipherSha256 } = encryptFile(new Uint8Array(plaintext));
  const sealedKeyForService = seal(deliveryPub, key);

  console.log(`file: ${filePathArg} (${plaintext.length} bytes plain, ${ciphertext.length} bytes cipher)`);
  console.log(`plainSha256:  ${plainSha256}`);
  console.log(`cipherSha256: ${cipherSha256}`);
  console.log(`sealedKeyForService: ${sealedKeyForService.length} bytes`);

  const filePath = `files/${cipherSha256.slice(2)}.bin`;
  console.log(`\nuploading ciphertext to DeWEB fallback (container ${container})...`);
  const ranges = chunkRanges(ciphertext.length, CHUNK_BYTES);
  const sha256Bytes32 = cipherSha256;
  const first = ciphertext.subarray(ranges[0].offset, ranges[0].offset + ranges[0].length);
  await sendAndWait(
    walletClient,
    publicClient,
    account,
    {
      to: registry,
      data: encodeFunctionData({
        abi: DEWEB_ABI.registry,
        functionName: "putFile",
        args: [container, filePath, "application/octet-stream", sha256Bytes32, toHex(first)],
      }),
    },
    `[1/${ranges.length + 1}] putFile ${filePath} (chunk 1/${ranges.length})`,
  );
  for (let i = 1; i < ranges.length; i++) {
    const c = ranges[i];
    const chunk = ciphertext.subarray(c.offset, c.offset + c.length);
    await sendAndWait(
      walletClient,
      publicClient,
      account,
      {
        to: registry,
        data: encodeFunctionData({
          abi: DEWEB_ABI.registry,
          functionName: "appendChunk",
          args: [container, filePath, BigInt(i), toHex(chunk)],
        }),
      },
      `[${i + 1}/${ranges.length + 1}] appendChunk ${filePath} (chunk ${i + 1}/${ranges.length})`,
    );
  }
  const cipherRef = `deweb:${container}/${filePath}`;
  console.log(`cipherRef: ${cipherRef}`);

  const basePrice = parseUnits(priceArg, 6); // USD0 has 6 decimals
  const meta = metaArg ?? "";
  console.log(`\nlisting product on ${market} (shop ${shopIdArg}, basePrice ${priceArg} USD0)...`);
  const { hash: listHash } = await sendAndWait(
    walletClient,
    publicClient,
    account,
    {
      to: market,
      data: encodeFunctionData({
        abi: MARKET_ABI,
        functionName: "listProduct",
        args: [BigInt(shopIdArg), basePrice, plainSha256, sha256Bytes32, cipherRef, toHex(sealedKeyForService), meta],
      }),
    },
    "listProduct",
  );

  const receipt = await waitForTransactionReceipt(publicClient, { hash: listHash });
  console.log(`\ndone. tx: ${listHash}, block ${receipt.blockNumber}`);
}

main().catch((e) => {
  console.error(`error: ${e.message}`);
  process.exit(1);
});
