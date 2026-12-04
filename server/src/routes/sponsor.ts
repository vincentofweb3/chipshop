// POST /api/shops/sponsor (CLAUDE.md §6).
//
// Real, unit-tested today: EIP-712 `CreateShop` signature recovery, salt
// replay protection, and the 2-per-address-per-day rate limit.
//
// Stubbed, with a clear thrown error: the actual sponsored tape-out +
// registerShop call, because it needs (a) T1's templateId taped out on
// mainnet and (b) a deployed ChipShopMarket -- both still null in
// deployments/xlayer.json as of Phase 1 kickoff (workstream A).

import { Hono } from "hono";
import { getAddress, isAddress, recoverTypedDataAddress, type Address, type Hex } from "viem";
import type { DB } from "../db/index.js";
import { checkAndIncrementRateLimit, claimSponsorSalt } from "../db/index.js";
import { BadRequestError, NotImplementedError, RateLimitedError } from "../lib/errors.js";
import { loadDeployments } from "../lib/deployments.js";

export const SPONSOR_RATE_LIMIT_PER_DAY = 2;

/** Domain + types for the owner's EIP-712 "CreateShop" authorization. */
export function sponsorTypedData(marketAddress: Address | undefined) {
  return {
    domain: {
      name: "ChipShop",
      version: "1",
      chainId: 196,
      // Until ChipShopMarket is deployed we have no real verifyingContract;
      // callers must re-sign once it is (see NOTE in deployments.ts usage
      // below) -- this is a known Phase-0->1 transition cost, flagged in
      // the gate report rather than hidden.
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

    if (!checkAndIncrementRateLimit(db, req.owner, SPONSOR_RATE_LIMIT_PER_DAY)) {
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

    // From here: relayer would tape out the 55-byte shop wrapper REF-ing T1
    // with policy bits from req.policy, pay TAPEOUT_FEE() (read live, never
    // hardcoded), transfer the new circuit NFT to req.owner, then call
    // registerShop(shopId, req.meta). Left unimplemented until the two
    // preconditions above are satisfied.
    throw new NotImplementedError("sponsored tape-out + registerShop call not implemented in this skeleton yet");
  });

  return app;
}
