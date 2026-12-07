// POST /api/shops/sponsor + POST /api/shops/sponsor/register (CLAUDE.md §6):
// the sponsored "Mint shop chip" flow (CLAUDE.md §2 -- "so it needs no OKB").
//
// Two phases, two signatures, because of a real sequencing constraint: the
// deployed ChipShopMarket's `registerShopFor(shopId, owner, meta, deadline,
// sig)` needs `shopId` baked into the signed EIP-712 message, but the shop
// doesn't have an id until after it's taped out -- so one pre-mint
// signature can't cover it.
//
//   Phase 1 (/sponsor): owner signs this server's own "CreateShop" message
//   (off-chain only, just an authorization/anti-replay/rate-limit gate) to
//   consent to a policy + meta. The relayer tapes out the 55-byte shop
//   wrapper (paying TAPEOUT_FEE()), transfers the new circuit NFT to the
//   owner, and returns {shopId, deadline}.
//
//   Phase 2 (/sponsor/register): now that shopId is known, the owner signs
//   the *contract's* real EIP-712 "RegisterShop" message (domain
//   "ChipShopMarket"/"1", per the deployed contract's `EIP712("ChipShopMarket",
//   "1")` constructor and `REGISTER_SHOP_TYPEHASH`). The relayer submits
//   `registerShopFor`, which independently re-checks `ownerOf(shopId) ==
//   owner` and the signature on chain -- this server's own checks here are
//   a fail-fast convenience, not the actual authorization boundary.

import { Hono } from "hono";
import { decodeEventLog, getAddress, isAddress, keccak256, recoverTypedDataAddress, toBytes, toHex, type Address, type Hex } from "viem";
import { bitsToPolicy, buildShopNetlist } from "@chipshop/circuits";
import type { DB } from "../db/index.js";
import { claimSponsorSalt, hasRateLimitRemaining, incrementRateLimit } from "../db/index.js";
import { BadRequestError, NotImplementedError, RateLimitedError } from "../lib/errors.js";
import { loadDeployments } from "../lib/deployments.js";
import { getRelayerWalletClient, parseAddress, publicClient, CHAIN_ID } from "../lib/chain.js";
import { withRetry } from "../lib/retry.js";
import { chipShopMarketAbi } from "../abi/market.js";
import { processorAbi } from "../abi/processor.js";

// Raised from 2 to 5 on 2026-12-07 (submission day): a failed attempt used
// to burn one of these for nothing (see the rate-limit-before-success fix
// below) -- a higher cap is cheap insurance against the same real tester
// getting walled off again by transient RPC flakiness on the busiest day
// for the shared public RPC.
export const SPONSOR_RATE_LIMIT_PER_DAY = 5;
const REGISTER_DEADLINE_SECONDS = 15 * 60;

/** Domain + types for the owner's EIP-712 "CreateShop" authorization -- our own off-chain gate, not read by any contract. */
export function sponsorTypedData(marketAddress: Address | undefined) {
  return {
    domain: {
      name: "ChipShop",
      version: "1",
      chainId: CHAIN_ID,
      verifyingContract: marketAddress ?? ("0x0000000000000000000000000000000000000000" as Address),
    },
    types: {
      CreateShop: [
        { name: "owner", type: "address" },
        { name: "policy", type: "uint8" },
        { name: "meta", type: "string" },
        { name: "salt", type: "bytes32" },
      ],
    },
    primaryType: "CreateShop" as const,
  };
}

/** Domain + types matching the deployed contract's real registerShopFor EIP-712 check. */
export function registerShopTypedData(marketAddress: Address) {
  return {
    domain: { name: "ChipShopMarket", version: "1", chainId: CHAIN_ID, verifyingContract: marketAddress },
    types: {
      RegisterShop: [
        { name: "shopId", type: "uint256" },
        { name: "owner", type: "address" },
        { name: "metaHash", type: "bytes32" },
        { name: "deadline", type: "uint256" },
      ],
    },
    primaryType: "RegisterShop" as const,
  };
}

export interface SponsorRequest {
  owner: Address;
  policy: number; // 0-7: bit0 PC, bit1 PA, bit2 PR
  meta: string;
  salt: Hex; // bytes32, client-generated, prevents replay
  signature: Hex;
}

export class InvalidSignatureError extends BadRequestError {}

/** Pure signature check -- recovers the signer and compares to `owner`. No RPC call needed for EOA signatures. */
export async function verifyCreateShopSignature(
  req: SponsorRequest,
  marketAddress: Address | undefined,
): Promise<boolean> {
  const { domain, types, primaryType } = sponsorTypedData(marketAddress);
  const recovered = await recoverTypedDataAddress({
    domain,
    types,
    primaryType,
    message: { owner: req.owner, policy: req.policy, meta: req.meta, salt: req.salt },
    signature: req.signature,
  });
  return getAddress(recovered) === getAddress(req.owner);
}

function validateSponsorRequest(body: unknown): SponsorRequest {
  if (typeof body !== "object" || body === null) throw new BadRequestError("body must be a JSON object");
  const b = body as Record<string, unknown>;
  if (typeof b.owner !== "string" || !isAddress(b.owner)) throw new BadRequestError("owner must be an address");
  if (typeof b.policy !== "number" || b.policy < 0 || b.policy > 7 || !Number.isInteger(b.policy)) {
    throw new BadRequestError("policy must be an integer 0-7 (bit0 PC, bit1 PA, bit2 PR)");
  }
  if (typeof b.meta !== "string") throw new BadRequestError("meta must be a string");
  if (typeof b.salt !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(b.salt)) {
    throw new BadRequestError("salt must be a 0x-prefixed 32-byte hex string");
  }
  if (typeof b.signature !== "string" || !/^0x[0-9a-fA-F]+$/.test(b.signature)) {
    throw new BadRequestError("signature must be a 0x-prefixed hex string");
  }
  return {
    owner: getAddress(b.owner),
    policy: b.policy,
    meta: b.meta,
    salt: b.salt as Hex,
    signature: b.signature as Hex,
  };
}

export interface RegisterShopMessage {
  shopId: bigint;
  owner: Address;
  meta: string;
  deadline: bigint;
  signature: Hex;
}

/** Matches the deployed contract's own check -- recovers the signer and compares to `owner`. */
export async function verifyRegisterShopSignature(req: RegisterShopMessage, marketAddress: Address): Promise<boolean> {
  const { domain, types, primaryType } = registerShopTypedData(marketAddress);
  const metaHash = keccak256(toBytes(req.meta));
  const recovered = await recoverTypedDataAddress({
    domain,
    types,
    primaryType,
    message: { shopId: req.shopId, owner: req.owner, metaHash, deadline: req.deadline },
    signature: req.signature,
  });
  return getAddress(recovered) === getAddress(req.owner);
}

export interface RegisterRequest {
  shopId: bigint;
  owner: Address;
  meta: string;
  deadline: bigint;
  signature: Hex;
}

function validateRegisterRequest(body: unknown): RegisterRequest {
  if (typeof body !== "object" || body === null) throw new BadRequestError("body must be a JSON object");
  const b = body as Record<string, unknown>;
  if (typeof b.shopId !== "string" && typeof b.shopId !== "number") throw new BadRequestError("shopId must be a decimal string or number");
  if (typeof b.owner !== "string" || !isAddress(b.owner)) throw new BadRequestError("owner must be an address");
  if (typeof b.meta !== "string") throw new BadRequestError("meta must be a string");
  if (typeof b.deadline !== "string" && typeof b.deadline !== "number") throw new BadRequestError("deadline must be a unix timestamp");
  if (typeof b.signature !== "string" || !/^0x[0-9a-fA-F]+$/.test(b.signature)) {
    throw new BadRequestError("signature must be a 0x-prefixed hex string");
  }
  return {
    shopId: BigInt(b.shopId as string | number),
    owner: getAddress(b.owner),
    meta: b.meta,
    deadline: BigInt(b.deadline as string | number),
    signature: b.signature as Hex,
  };
}

export function sponsorRoute(db: DB) {
  const app = new Hono();

  app.post("/api/shops/sponsor", async (c) => {
    const body = await c.req.json().catch(() => {
      throw new BadRequestError("invalid JSON body");
    });
    const req = validateSponsorRequest(body);

    const deployments = loadDeployments();
    const marketAddress = (deployments.chipshop.market.address ?? undefined) as Address | undefined;

    const ok = await verifyCreateShopSignature(req, marketAddress);
    if (!ok) throw new InvalidSignatureError("signature does not match owner for EIP-712 CreateShop");

    if (!claimSponsorSalt(db, req.owner, req.salt)) {
      throw new InvalidSignatureError("salt already used -- replayed signature");
    }

    // Read-only check here (fail fast, don't spend relayer gas if already at
    // the limit); the actual increment happens only after the mint+transfer
    // below truly succeeds on chain, so a failed attempt never burns the
    // user's daily quota for nothing.
    if (!hasRateLimitRemaining(db, req.owner, SPONSOR_RATE_LIMIT_PER_DAY)) {
      throw new RateLimitedError(`rate limit: max ${SPONSOR_RATE_LIMIT_PER_DAY} sponsored shops per address per day`);
    }

    if (!deployments.chipshop.templateT1.id) {
      throw new NotImplementedError(
        "pending Phase 1: T1 'ChipShop Standard License v1' template is not yet taped out on mainnet " +
          "(deployments/xlayer.json chipshop.templateT1.id is null) -- cannot build the shop wrapper netlist yet",
      );
    }
    if (!marketAddress) {
      throw new NotImplementedError(
        "pending Phase 1: ChipShopMarket is not yet deployed (deployments/xlayer.json chipshop.market.address is null) " +
          "-- registerShop() has nowhere to call",
      );
    }

    const processorAddress = parseAddress(deployments.chipshop.processor.circuits, "chipshop.processor.circuits");
    const policy = bitsToPolicy(req.policy);
    const netlist = buildShopNetlist(toBytes(processorAddress), BigInt(deployments.chipshop.templateT1.id), policy);

    const wallet = getRelayerWalletClient();
    const fee = await withRetry(() =>
      publicClient.readContract({ address: processorAddress, abi: processorAbi, functionName: "TAPEOUT_FEE" }),
    );

    const { request: tapeoutRequest } = await withRetry(() =>
      publicClient.simulateContract({
        address: processorAddress,
        abi: processorAbi,
        functionName: "tapeout",
        args: [toHex(netlist), 5, 8],
        value: fee,
        account: wallet.account,
      }),
    );
    // writeContract is NOT retried: a "timeout" here can mean the tx was
    // actually broadcast and we just didn't see the response in time, and a
    // retry would fetch a fresh nonce and risk a double tapeout (paying the
    // fee twice, minting two NFTs). waitForTransactionReceipt is just
    // polling, so it's safe to retry.
    const tapeoutTx = await wallet.writeContract(tapeoutRequest);
    const tapeoutReceipt = await withRetry(() => publicClient.waitForTransactionReceipt({ hash: tapeoutTx }));
    if (tapeoutReceipt.status !== "success") {
      throw new Error(`tapeout reverted on chain (tx ${tapeoutTx})`);
    }

    let shopId: bigint | undefined;
    for (const log of tapeoutReceipt.logs) {
      if (log.address.toLowerCase() !== processorAddress.toLowerCase()) continue;
      try {
        const decoded = decodeEventLog({ abi: processorAbi, data: log.data, topics: log.topics, eventName: "TapedOut" });
        shopId = decoded.args.id;
        break;
      } catch {
        continue;
      }
    }
    if (shopId === undefined) throw new Error(`TapedOut event not found in tapeout tx ${tapeoutTx}`);

    const { request: transferRequest } = await withRetry(() =>
      publicClient.simulateContract({
        address: processorAddress,
        abi: processorAbi,
        functionName: "transferFrom",
        args: [wallet.account.address, req.owner, shopId],
        account: wallet.account,
      }),
    );
    const transferTx = await wallet.writeContract(transferRequest);
    const transferReceipt = await withRetry(() => publicClient.waitForTransactionReceipt({ hash: transferTx }));
    if (transferReceipt.status !== "success") {
      throw new Error(`shop NFT transfer reverted on chain (tx ${transferTx})`);
    }

    // Only now -- the shop NFT is confirmed in the owner's wallet on chain --
    // does this attempt count against the daily quota. A failure anywhere
    // above throws before this line, so it costs the user nothing.
    incrementRateLimit(db, req.owner);

    const deadline = BigInt(Math.floor(Date.now() / 1000) + REGISTER_DEADLINE_SECONDS);
    return c.json({ shopId: shopId.toString(), deadline: deadline.toString(), tapeoutTx, transferTx });
  });

  app.post("/api/shops/sponsor/register", async (c) => {
    const body = await c.req.json().catch(() => {
      throw new BadRequestError("invalid JSON body");
    });
    const req = validateRegisterRequest(body);

    const deployments = loadDeployments();
    const marketAddress = parseAddress(deployments.chipshop.market.address, "chipshop.market.address");

    if (BigInt(Math.floor(Date.now() / 1000)) > req.deadline) {
      throw new BadRequestError("deadline has already passed -- ask the owner to sign again");
    }

    if (!(await verifyRegisterShopSignature(req, marketAddress))) {
      throw new InvalidSignatureError("signature does not match owner for EIP-712 RegisterShop");
    }

    const wallet = getRelayerWalletClient();
    const { request } = await withRetry(() =>
      publicClient.simulateContract({
        address: marketAddress,
        abi: chipShopMarketAbi,
        functionName: "registerShopFor",
        args: [req.shopId, req.owner, req.meta, req.deadline, req.signature],
        account: wallet.account,
      }),
    );
    const registerTx = await wallet.writeContract(request);
    // Wait for confirmation before reporting success -- previously this
    // returned right after broadcast, so a late revert (e.g. the signed
    // deadline lapsing while the relayer's tx sat in the mempool) would
    // still show the seller "Done [checkmark]" in the UI even though the shop was
    // never actually registered on chain.
    const registerReceipt = await withRetry(() => publicClient.waitForTransactionReceipt({ hash: registerTx }));
    if (registerReceipt.status !== "success") {
      throw new Error(`registerShopFor reverted on chain (tx ${registerTx}) -- ask the owner to sign again`);
    }
    return c.json({ registerTx });
  });

  return app;
}
