// The agent side of the x402 flow (CLAUDE.md §6's MCP `buy` tool: "runs the
// x402 flow with an agent key from env (AGENT_PK) and returns a decrypted
// local file path"). This is a real x402 client: it GETs the 402, builds
// and signs the USD0 EIP-3009 authorization itself, GETs again with
// X-PAYMENT, then decrypts the result locally -- the same pipeline
// app/src/lib/buy.ts drives from a browser wallet, but signed headlessly
// with AGENT_PK and settled over this server's own x402 endpoint.

import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encodeAbiParameters, keccak256, parseAbi, parseAbiParameters, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { deriveBuyerKey, buyerKeySignMessage, unseal, decryptFile } from "@chipshop/crypto";
import { publicClient, parseAddress, CHAIN_ID } from "../src/lib/chain.js";
import { loadDeployments } from "../src/lib/deployments.js";
import { getProductListing } from "../src/lib/purchaseFlow.js";

const SITE_REGISTRY_ABI = parseAbi(["function read(address container, string path) view returns (bytes)"]);

function apiBase(): string {
  const configured = process.env.PUBLIC_BASE_URL?.trim();
  return configured || `http://localhost:${process.env.PORT ?? "8787"}`;
}

const BUY_NONCE_PARAMS = parseAbiParameters("address, uint256, uint8, bytes32, bytes32");

function computeBuyNonce(market: Hex, productId: bigint, userInputs: number, buyerKey: Hex, salt: Hex): Hex {
  return keccak256(encodeAbiParameters(BUY_NONCE_PARAMS, [market, productId, userInputs, buyerKey, salt]));
}

function randomHex32(): Hex {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `0x${Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("")}` as Hex;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToHex(b: Uint8Array): Hex {
  return `0x${Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("")}` as Hex;
}

export interface AgentBuyResult {
  receiptId: string;
  txHash: string;
  filePath: string;
  price: string;
}

/** Runs the real x402 purchase + decrypt for one product, using AGENT_PK. */
export async function agentBuy(productId: bigint, use: number, seats: number): Promise<AgentBuyResult> {
  const pk = process.env.AGENT_PK;
  if (!pk) throw new Error("AGENT_PK is not set -- the MCP buy tool needs its own funded agent wallet.");
  const account = privateKeyToAccount(pk.startsWith("0x") ? (pk as Hex) : (`0x${pk}` as Hex));

  const deployments = loadDeployments();
  const market = parseAddress(deployments.chipshop.market.address, "chipshop.market.address");
  const usdt0 = deployments.usdt0 as Hex;

  // 1. Derive the buyerKey the same way a human browser would (CLAUDE.md §5).
  const keyMessage = buyerKeySignMessage(account.address, CHAIN_ID);
  const keySignature = await account.signMessage({ message: keyMessage });
  const { sk, buyerKey } = deriveBuyerKey(keySignature);
  const buyerKeyHex = bytesToHex(buyerKey);

  // 2. GET the 402 to read the live price for this exact license.
  const base = apiBase();
  const quoteUrl = `${base}/x402/products/${productId}?use=${use}&seats=${seats}&key=${buyerKeyHex}`;
  const quoteRes = await fetch(quoteUrl);
  if (quoteRes.status !== 402) {
    throw new Error(`expected 402 from ${quoteUrl}, got ${quoteRes.status}: ${await quoteRes.text()}`);
  }
  const quoteBody = (await quoteRes.json()) as { accepts: { maxAmountRequired: string; extra: { userInputs: number } }[] };
  const accept = quoteBody.accepts[0]!;
  const price = BigInt(accept.maxAmountRequired);
  const userInputs = accept.extra.userInputs;

  // 3. Build + sign the USD0 EIP-3009 authorization ourselves.
  const salt = randomHex32();
  const nonce = computeBuyNonce(market, productId, userInputs, buyerKeyHex, salt);
  const now = Math.floor(Date.now() / 1000);
  const validAfter = 0n;
  const validBefore = BigInt(now + 1800);

  const signature = await account.signTypedData({
    domain: { name: "USD₮0", version: "1", chainId: CHAIN_ID, verifyingContract: usdt0 },
    types: {
      ReceiveWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
      ],
    },
    primaryType: "ReceiveWithAuthorization",
    message: { from: account.address, to: market, value: price, validAfter, validBefore, nonce },
  });

  const paymentPayload = {
    payload: {
      signature,
      authorization: {
        from: account.address,
        to: market,
        value: price.toString(),
        validAfter: validAfter.toString(),
        validBefore: validBefore.toString(),
        nonce,
        salt,
      },
    },
  };
  const xPayment = Buffer.from(JSON.stringify(paymentPayload)).toString("base64");

  // 4. Settle: GET again with X-PAYMENT. This submits the real on-chain tx.
  const settleRes = await fetch(quoteUrl, { headers: { "X-PAYMENT": xPayment } });
  if (!settleRes.ok) {
    throw new Error(`x402 settle failed (${settleRes.status}): ${await settleRes.text()}`);
  }
  const settled = (await settleRes.json()) as { receiptId: string; txHash: string; sealedKey: Hex };

  // 5. Decrypt locally: unseal the delivered key, read the ciphertext back
  // from DeWEB directly (same contract read app/src/lib/library.ts uses),
  // and decrypt.
  const K = unseal(sk, hexToBytes(settled.sealedKey));
  const deployBlock = BigInt(deployments.chipshop.market.deployBlock ?? 0);
  const listing = await getProductListing(market, productId, deployBlock);
  const [, containerAndPath] = listing.cipherRef.split(":");
  const [container, ...pathParts] = containerAndPath!.split("/");
  const path = pathParts.join("/");

  const ciphertextHex = await publicClient.readContract({
    address: deployments.tapeout.siteRegistry as Hex,
    abi: SITE_REGISTRY_ABI,
    functionName: "read",
    args: [container as Hex, path],
  });
  const ciphertext = hexToBytes(ciphertextHex);
  const { plaintext } = decryptFile(ciphertext, K);

  const dir = join(tmpdir(), "chipshop-mcp");
  await mkdir(dir, { recursive: true });
  const filename = path.split("/").pop() || `receipt-${settled.receiptId}.bin`;
  const filePath = join(dir, filename);
  await writeFile(filePath, plaintext);

  return { receiptId: settled.receiptId, txHash: settled.txHash, filePath, price: price.toString() };
}
