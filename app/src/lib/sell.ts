// The real "Mint shop chip" flow (CLAUDE.md §2/§7 #/sell): two signatures,
// zero gas for the seller. See server/src/routes/sponsor.ts for why it's
// two phases -- the contract's registerShopFor signature has to include
// the shopId, which doesn't exist until after minting.

import { keccak256, toBytes } from "viem";
import { DEPLOYMENTS } from "./deployments.js";
import type { ShopPolicy } from "./license.js";
import { X_LAYER_CHAIN_ID } from "./wallet.js";
import type { WalletState } from "./wallet.js";

/** bit0 PC, bit1 PA, bit2 PR -- matches @chipshop/circuits' shop.ts (not a dependency here, so mirrored). */
function policyToBits(policy: ShopPolicy): number {
  return (policy.pc ? 1 : 0) | ((policy.pa ? 1 : 0) << 1) | ((policy.pr ? 1 : 0) << 2);
}

const API_BASE = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE ?? "http://localhost:8787";

function randomHex32(): `0x${string}` {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `0x${Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export type MintStep = "signing-create" | "minting" | "signing-register" | "registering" | "done";

export interface MintResult {
  shopId: string;
  tapeoutTx: `0x${string}`;
  transferTx: `0x${string}`;
  registerTx: `0x${string}`;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(`${path} failed (${res.status}): ${errBody.message ?? res.statusText}`);
  }
  return res.json() as Promise<T>;
}

export async function mintShop(
  wallet: Pick<WalletState, "address" | "signTypedData">,
  policy: ShopPolicy,
  meta: string,
  onStep: (step: MintStep) => void,
): Promise<MintResult> {
  if (!wallet.address) throw new Error("Connect a wallet first.");
  const owner = wallet.address as `0x${string}`;

  onStep("signing-create");
  const salt = randomHex32();
  const policyBits = policyToBits(policy);
  const createSig = await wallet.signTypedData({
    domain: { name: "ChipShop", version: "1", chainId: X_LAYER_CHAIN_ID, verifyingContract: "0x0000000000000000000000000000000000000000" },
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
        { name: "verifyingContract", type: "address" },
      ],
      CreateShop: [
        { name: "owner", type: "address" },
        { name: "policy", type: "uint8" },
        { name: "meta", type: "string" },
        { name: "salt", type: "bytes32" },
      ],
    },
    primaryType: "CreateShop",
    message: { owner, policy: policyBits, meta, salt },
  });

  onStep("minting");
  const minted = await postJson<{ shopId: string; deadline: string; tapeoutTx: `0x${string}`; transferTx: `0x${string}` }>(
    "/api/shops/sponsor",
    { owner, policy: policyBits, meta, salt, signature: createSig },
  );

  onStep("signing-register");
  // NOTE: this domain's verifyingContract must be the real ChipShopMarket
  // address -- the sponsor endpoint reads the same deployments/xlayer.json
  // when verifying, so this has to match exactly or the signature recovers
  // to the wrong signer on chain.
  const market = DEPLOYMENTS.chipshop.market.address;
  if (!market) throw new Error("ChipShopMarket is not deployed yet.");

  const registerSig = await wallet.signTypedData({
    domain: { name: "ChipShopMarket", version: "1", chainId: X_LAYER_CHAIN_ID, verifyingContract: market },
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
        { name: "verifyingContract", type: "address" },
      ],
      RegisterShop: [
        { name: "shopId", type: "uint256" },
        { name: "owner", type: "address" },
        { name: "metaHash", type: "bytes32" },
        { name: "deadline", type: "uint256" },
      ],
    },
    primaryType: "RegisterShop",
    message: { shopId: minted.shopId, owner, metaHash: keccak256(toBytes(meta)), deadline: minted.deadline },
  });

  onStep("registering");
  const registered = await postJson<{ registerTx: `0x${string}` }>("/api/shops/sponsor/register", {
    shopId: minted.shopId,
    owner,
    meta,
    deadline: minted.deadline,
    signature: registerSig,
  });

  onStep("done");
  return { shopId: minted.shopId, tapeoutTx: minted.tapeoutTx, transferTx: minted.transferTx, registerTx: registered.registerTx };
}
