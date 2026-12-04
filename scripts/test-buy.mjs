#!/usr/bin/env node
// A real test purchase via the `buy()` fallback path (approve + buy, no
// relayer needed) -- CLAUDE.md §4. Derives the buyer's X25519 `buyerKey`
// from a real wallet signature (the exact flow a human buyer's browser
// would run), approves exactly the quoted price in USD0, then buys.
//
//   node scripts/test-buy.mjs <productId> <userInputsDecimal> <buyerWalletEnvVarName>
//
// userInputsDecimal: 0-31 (5 bits: U[0:1], A[2], S[3:4]). 0 = personal, 1 seat.

import dotenv from "dotenv";
import path from "node:path";
import { createWalletClient, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { readContract, sendTransaction, waitForTransactionReceipt } from "viem/actions";
import { deriveBuyerKey, buyerKeySignMessage } from "@chipshop/crypto";
import { loadDeployments, REPO_ROOT } from "./lib/config.mjs";
import { makeClient } from "./lib/deweb.mjs";

dotenv.config({ path: path.join(REPO_ROOT, ".env") });

const USDT0_ABI = parseAbi(["function approve(address spender, uint256 value) returns (bool)"]);
const MARKET_ABI = parseAbi([
  "function quote(uint256 productId, uint8 userInputs) view returns (bool allowed, uint256 price, uint8 outputs)",
  "function buy(uint256 productId, uint8 userInputs, bytes32 buyerKey)",
  "function receipts(uint256 receiptId) view returns (uint256 productId, address buyer, uint8 inputs, uint8 outputs, uint96 paid, uint64 paidAt, uint8 status, bytes32 buyerKey)",
]);

function toHex(b) {
  return `0x${Buffer.from(b).toString("hex")}`;
}

async function sendAndWait(walletClient, publicClient, account, tx, label) {
  console.log(`  ${label}`);
  const hash = await sendTransaction(walletClient, { account, to: tx.to, data: tx.data, value: tx.value ?? 0n });
  const receipt = await waitForTransactionReceipt(publicClient, { hash });
  if (receipt.status !== "success") throw new Error(`${label} reverted: ${hash}`);
  console.log(`    ${hash}  (gas used ${receipt.gasUsed})`);
  return hash;
}

async function main() {
  const [productIdArg, userInputsArg, pkEnvVar] = process.argv.slice(2);
  if (!productIdArg || userInputsArg === undefined || !pkEnvVar) {
    console.error("usage: node scripts/test-buy.mjs <productId> <userInputsDecimal> <buyerWalletEnvVarName>");
    process.exit(1);
  }
  const deployments = loadDeployments();
  const market = deployments.chipshop.market.address;
  const usdt0 = deployments.usdt0;

  const pk = process.env[pkEnvVar];
  if (!pk || !pk.trim().startsWith("0x")) throw new Error(`${pkEnvVar} is not set in .env`);
  const account = privateKeyToAccount(pk.trim());
  const rpc = process.env.RPC_URL || "https://rpc.xlayer.tech";
  const walletClient = createWalletClient({ account, transport: http(rpc) });
  const publicClient = makeClient(rpc);

  console.log(`buyer: ${account.address}`);

  // 1. Derive the buyerKey from a real wallet signature (same flow the app's browser runs).
  const message = buyerKeySignMessage(account.address);
  const signature = await walletClient.signMessage({ account, message });
  const { buyerKey } = deriveBuyerKey(signature);
  console.log(`buyerKey: ${toHex(buyerKey)}`);

  // 2. Quote, so we approve/pay exactly what the chip computes -- never a guessed amount.
  const [allowed, price, outputs] = await readContract(publicClient, {
    address: market,
    abi: MARKET_ABI,
    functionName: "quote",
    args: [BigInt(productIdArg), Number(userInputsArg)],
  });
  console.log(`quote: allowed=${allowed} price=${price} (${Number(price) / 1e6} USD0) outputs=0x${outputs.toString(16).padStart(2, "0")}`);
  if (!allowed) throw new Error("quote says not allowed -- refusing to pay");

  const { encodeFunctionData } = await import("viem");

  // 3. Approve exactly `price`, nothing more.
  await sendAndWait(
    walletClient,
    publicClient,
    account,
    { to: usdt0, data: encodeFunctionData({ abi: USDT0_ABI, functionName: "approve", args: [market, price] }) },
    `approve ${price} USD0 units to market`,
  );

  // 4. Buy.
  const buyHash = await sendAndWait(
    walletClient,
    publicClient,
    account,
    {
      to: market,
      data: encodeFunctionData({
        abi: MARKET_ABI,
        functionName: "buy",
        args: [BigInt(productIdArg), Number(userInputsArg), toHex(buyerKey)],
      }),
    },
    "buy",
  );

  console.log(`\ndone. tx: ${buyHash}`);
  console.log(`buyerKey (save this -- needed to decrypt): ${toHex(buyerKey)}`);
}

main().catch((e) => {
  console.error(`error: ${e.message}`);
  process.exit(1);
});
