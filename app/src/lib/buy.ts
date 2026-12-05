// The real human-buyer checkout (CLAUDE.md §2, §5, §7): one signature, no
// gas, delivered in seconds. Two signatures total, both free for the
// buyer -- `personal_sign` to derive the X25519 buyerKey (CLAUDE.md §5) and
// `eth_signTypedData_v4` to authorize the USD₮0 payment (EIP-3009
// `ReceiveWithAuthorization`) -- then the relayer (paying its own gas)
// submits `buyWithAuthorization` on the buyer's behalf.
//
// The USD₮0 EIP-712 domain below is not guessed: `version: "1"` was found
// by brute-forcing candidate domains offline and comparing the resulting
// domain separator against the live `DOMAIN_SEPARATOR()` read in Spike S0
// (docs/ADDRESSES.md) -- it matches exactly. `version()` itself reverts on
// the token, so this is the only way to recover it.

import { decodeEventLog, encodeAbiParameters, hexToSignature, keccak256, parseAbi, parseAbiParameters } from "viem";
import { buyerKeySignMessage, deriveBuyerKey } from "@chipshop/crypto";
import { withFallbackRpc } from "./chain.js";
import { DEPLOYMENTS } from "./deployments.js";
import { decryptReceipt } from "./library.js";
import type { WalletState } from "./wallet.js";
import { X_LAYER_CHAIN_ID } from "./wallet.js";

const API_BASE = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE ?? "http://localhost:8787";

const MARKET_ABI = parseAbi([
  "event Purchased(uint256 indexed receiptId, uint256 indexed productId, address indexed from, uint8 userInputs, uint8 outputs, uint256 price, bytes32 buyerKey)",
  "function receipts(uint256 receiptId) view returns (uint256 productId, address buyer, uint8 inputs, uint8 outputs, uint96 paid, uint64 paidAt, uint8 status, bytes32 buyerKey)",
]);

const BUY_NONCE_PARAMS = parseAbiParameters("address, uint256, uint8, bytes32, bytes32");

function computeBuyNonce(market: `0x${string}`, productId: bigint, userInputs: number, buyerKey: `0x${string}`, salt: `0x${string}`): `0x${string}` {
  return keccak256(encodeAbiParameters(BUY_NONCE_PARAMS, [market, productId, userInputs, buyerKey, salt]));
}

function randomHex32(): `0x${string}` {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `0x${Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export type BuyStep = "signing-key" | "signing-payment" | "paying" | "waiting-delivery" | "decrypting" | "done";

export interface BuyResult {
  receiptId: bigint;
  txHash: `0x${string}`;
  plaintext: Uint8Array;
  filename: string;
}

/**
 * Runs the full gasless checkout: derive buyerKey, sign the USD₮0
 * authorization, relay it, wait for on-chain delivery, then decrypt.
 * `onStep` fires once per stage for the UI's progress stepper.
 */
export async function buyProduct(
  wallet: Pick<WalletState, "address" | "signMessage" | "signTypedData">,
  productId: bigint,
  userInputs: number,
  price: bigint,
  onStep: (step: BuyStep) => void,
): Promise<BuyResult> {
  if (!wallet.address) throw new Error("Connect a wallet first.");
  const from = wallet.address as `0x${string}`;
  const market = DEPLOYMENTS.chipshop.market.address as `0x${string}` | null;
  if (!market) throw new Error("ChipShopMarket is not deployed yet.");
  const usdt0 = DEPLOYMENTS.usdt0 as `0x${string}`;

  onStep("signing-key");
  const keyMessage = buyerKeySignMessage(from, X_LAYER_CHAIN_ID);
  const keySignature = await wallet.signMessage(keyMessage);
  const { sk, buyerKey } = deriveBuyerKey(keySignature);
  const buyerKeyHex = `0x${Array.from(buyerKey).map((b) => b.toString(16).padStart(2, "0")).join("")}` as `0x${string}`;

  const salt = randomHex32();
  const nonce = computeBuyNonce(market, productId, userInputs, buyerKeyHex, salt);
  const now = Math.floor(Date.now() / 1000);
  const validAfter = 0n;
  const validBefore = BigInt(now + 1800);

  onStep("signing-payment");
  const typedData = {
    domain: { name: "USD₮0", version: "1", chainId: X_LAYER_CHAIN_ID, verifyingContract: usdt0 },
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
        { name: "verifyingContract", type: "address" },
      ],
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
    message: { from, to: market, value: price.toString(), validAfter: validAfter.toString(), validBefore: validBefore.toString(), nonce },
  };
  const signature = await wallet.signTypedData(typedData);
  const { r, s, v } = hexToSignature(signature as `0x${string}`);

  onStep("paying");
  const res = await fetch(`${API_BASE}/api/relay/buy`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      productId: productId.toString(),
      userInputs,
      buyerKey: buyerKeyHex,
      from,
      value: price.toString(),
      validAfter: validAfter.toString(),
      validBefore: validBefore.toString(),
      salt,
      v: Number(v),
      r,
      s,
    }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(`relay/buy failed (${res.status}): ${body.message ?? res.statusText}`);
  }
  const { txHash } = (await res.json()) as { txHash: `0x${string}` };

  const receiptId = await withFallbackRpc(async (client) => {
    const receipt = await client.waitForTransactionReceipt({ hash: txHash });
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== market.toLowerCase()) continue;
      try {
        const decoded = decodeEventLog({ abi: MARKET_ABI, data: log.data, topics: log.topics, eventName: "Purchased" });
        return decoded.args.receiptId;
      } catch {
        continue;
      }
    }
    throw new Error("Purchased event not found in the payment transaction.");
  });

  onStep("waiting-delivery");
  const deadline = Date.now() + 60_000;
  let delivered = false;
  while (Date.now() < deadline) {
    const [, , , , , , status] = await withFallbackRpc((client) =>
      client.readContract({ address: market, abi: MARKET_ABI, functionName: "receipts", args: [receiptId] }),
    );
    if (status === 2) {
      delivered = true;
      break;
    }
    if (status === 3) throw new Error("Purchase was refunded instead of delivered.");
    await new Promise((r2) => setTimeout(r2, 2000));
  }
  if (!delivered) throw new Error("Delivery is taking longer than expected -- check your Library shortly.");

  onStep("decrypting");
  const { plaintext, filename } = await decryptReceipt(receiptId, sk);

  onStep("done");
  return { receiptId, txHash, plaintext, filename };
}
