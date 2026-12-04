// POST /api/relay/buy (CLAUDE.md §6).
//
// Real, unit-tested today: request validation and the purchase-binding
// nonce computation (`computeBuyNonce`), which the relayer derives itself
// rather than trusting the client -- this is exactly the check that stops
// the front-running attack CLAUDE.md §4 calls out.
//
// Stubbed: the actual `simulateContract` + `writeContract` call against
// ChipShopMarket, because it's not deployed yet.

import { Hono } from "hono";
import { getAddress, isAddress, isHex, type Address, type Hex } from "viem";
import { computeBuyNonce } from "../lib/buyNonce.js";
import { loadDeployments } from "../lib/deployments.js";
import { BadRequestError, NotImplementedError } from "../lib/errors.js";
import { chipShopMarketAbi } from "../abi/market.js";
import { getRelayerWalletClient, parseAddress, publicClient } from "../lib/chain.js";

export interface RelayBuyRequest {
  productId: bigint;
  userInputs: number;
  buyerKey: Hex; // bytes32
  from: Address;
  value: bigint;
  validAfter: bigint;
  validBefore: bigint;
  salt: Hex; // bytes32
  v: number;
  r: Hex;
  s: Hex;
}

function validateRelayBuyRequest(body: unknown): RelayBuyRequest {
  if (typeof body !== "object" || body === null) throw new BadRequestError("body must be a JSON object");
  const b = body as Record<string, unknown>;
  const str = (k: string): string => {
    if (typeof b[k] !== "string") throw new BadRequestError(`${k} must be a string`);
    return b[k] as string;
  };
  const num = (k: string): number => {
    if (typeof b[k] !== "number" || !Number.isInteger(b[k])) throw new BadRequestError(`${k} must be an integer`);
    return b[k] as number;
  };
  const bigint = (k: string): bigint => {
    try {
      return BigInt(str(k));
    } catch {
      throw new BadRequestError(`${k} must be a decimal or 0x-hex string`);
    }
  };
  const addr = (k: string): Address => {
    const v = str(k);
    if (!isAddress(v)) throw new BadRequestError(`${k} must be an address`);
    return getAddress(v);
  };
  const hex32 = (k: string): Hex => {
    const v = str(k);
    if (!isHex(v) || v.length !== 66) throw new BadRequestError(`${k} must be a 0x-prefixed 32-byte hex string`);
    return v as Hex;
  };

  return {
    productId: bigint("productId"),
    userInputs: num("userInputs"),
    buyerKey: hex32("buyerKey"),
    from: addr("from"),
    value: bigint("value"),
    validAfter: bigint("validAfter"),
    validBefore: bigint("validBefore"),
    salt: hex32("salt"),
    v: num("v"),
    r: hex32("r"),
    s: hex32("s"),
  };
}

export function relayBuyRoute() {
  const app = new Hono();

  app.post("/api/relay/buy", async (c) => {
    const body = await c.req.json().catch(() => {
      throw new BadRequestError("invalid JSON body");
    });
    const req = validateRelayBuyRequest(body);

    const deployments = loadDeployments();
    const marketAddressStr = deployments.chipshop.market.address;
    if (!marketAddressStr) {
      throw new NotImplementedError(
        "pending Phase 1: ChipShopMarket is not yet deployed (deployments/xlayer.json chipshop.market.address is null)",
      );
    }
    const marketAddress = parseAddress(marketAddressStr, "chipshop.market.address");

    // Derived independently -- never trust a client-supplied nonce. This is
    // what makes the front-run-with-a-different-productId attack revert on
    // chain: the signature was over a specific nonce, and only this exact
    // (productId, userInputs, buyerKey, salt) tuple reproduces it.
    const nonce = computeBuyNonce(marketAddress, req.productId, req.userInputs, req.buyerKey, req.salt);

    const wallet = getRelayerWalletClient();
    const { request } = await publicClient.simulateContract({
      address: marketAddress,
      abi: chipShopMarketAbi,
      functionName: "buyWithAuthorization",
      args: [
        req.productId,
        req.userInputs,
        req.buyerKey,
        req.from,
        req.value,
        req.validAfter,
        req.validBefore,
        req.salt,
        req.v,
        req.r,
        req.s,
      ],
      account: wallet.account,
    });
    const txHash = await wallet.writeContract(request);
    return c.json({ txHash, nonce });
  });

  return app;
}
