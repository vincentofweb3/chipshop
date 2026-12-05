// GET /x402/products/:id (CLAUDE.md §6) -- x402 payment-required flow.
//
// No X-PAYMENT header: live quote() against ChipShopMarket, 402 + accepts[].
// With an X-PAYMENT header: verifies the EIP-3009 authorization matches the
// live quote, submits buyWithAuthorization via the relayer (the same
// submitBuyWithAuthorization used by /api/relay/buy -- see purchaseFlow.ts),
// waits for delivery, and returns {receiptId, txHash, cipherUrl, sealedKey}.

import { Hono } from "hono";
import { getAddress, hexToSignature, isAddress, isHex, type Address, type Hex } from "viem";
import { loadDeployments } from "../lib/deployments.js";
import { BadRequestError, NotImplementedError } from "../lib/errors.js";
import { chipShopMarketAbi } from "../abi/market.js";
import { publicClient, parseAddress } from "../lib/chain.js";
import { getProductListing, submitBuyWithAuthorization, waitForDelivery, waitForReceiptId } from "../lib/purchaseFlow.js";

export interface X402Query {
  use: number; // 0-3
  seats: number; // 0-3
  key: Hex; // buyerKey, bytes32
}

export function parseX402Query(use: string | undefined, seats: string | undefined, key: string | undefined): X402Query {
  const useNum = Number(use);
  const seatsNum = Number(seats);
  if (!Number.isInteger(useNum) || useNum < 0 || useNum > 3) throw new BadRequestError("use must be 0-3");
  if (!Number.isInteger(seatsNum) || seatsNum < 0 || seatsNum > 3) throw new BadRequestError("seats must be 0-3");
  if (!key || !isHex(key) || key.length !== 66) throw new BadRequestError("key must be a 0x-prefixed 32-byte hex buyerKey");
  return { use: useNum, seats: seatsNum, key: key as Hex };
}

/** Packs (use, seats) into the market's 5-bit `userInputs` (A=0: x402 buyers are always agents here per CLAUDE.md's AI-agent flow). */
export function x402UserInputs(q: X402Query, isAgent = true): number {
  return (q.use & 0b11) | ((isAgent ? 1 : 0) << 2) | ((q.seats & 0b11) << 3);
}

/**
 * The `extra.nonceRule` we advertise in the 402 body needs a `salt` that
 * isn't part of the standard x402 "exact"/EIP-3009 authorization object, so
 * we carry it alongside the standard fields in `authorization.salt`. Base64
 * JSON, matching the x402 convention for the X-PAYMENT header's content.
 */
export interface X402PaymentPayload {
  signature: Hex;
  authorization: {
    from: Address;
    to: Address;
    value: string;
    validAfter: string;
    validBefore: string;
    nonce: Hex;
    salt: Hex;
  };
}

export function parseX402PaymentHeader(header: string): X402PaymentPayload {
  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  } catch {
    throw new BadRequestError("X-PAYMENT header must be base64-encoded JSON");
  }
  const d = decoded as Record<string, unknown>;
  const payload = (d.payload ?? d) as Record<string, unknown>;
  const auth = payload.authorization as Record<string, unknown> | undefined;
  if (
    typeof payload.signature !== "string" ||
    !isHex(payload.signature) ||
    !auth ||
    typeof auth.from !== "string" ||
    !isAddress(auth.from) ||
    typeof auth.to !== "string" ||
    !isAddress(auth.to) ||
    typeof auth.value !== "string" ||
    typeof auth.validAfter !== "string" ||
    typeof auth.validBefore !== "string" ||
    typeof auth.nonce !== "string" ||
    !isHex(auth.nonce) ||
    typeof auth.salt !== "string" ||
    !isHex(auth.salt)
  ) {
    throw new BadRequestError("X-PAYMENT payload is missing or malformed (expect {payload:{signature, authorization:{from,to,value,validAfter,validBefore,nonce,salt}}})");
  }
  return {
    signature: payload.signature as Hex,
    authorization: {
      from: getAddress(auth.from),
      to: getAddress(auth.to),
      value: auth.value,
      validAfter: auth.validAfter,
      validBefore: auth.validBefore,
      nonce: auth.nonce as Hex,
      salt: auth.salt as Hex,
    },
  };
}

export function x402Route(baseUrlFromEnv: () => string) {
  const app = new Hono();

  app.get("/x402/products/:id", async (c) => {
    const productId = c.req.param("id");
    const query = parseX402Query(c.req.query("use"), c.req.query("seats"), c.req.query("key"));
    const userInputs = x402UserInputs(query);

    const deployments = loadDeployments();
    const marketAddressStr = deployments.chipshop.market.address;
    if (!marketAddressStr) {
      throw new NotImplementedError(
        "pending Phase 1: ChipShopMarket is not deployed yet -- no live quote() to build maxAmountRequired from",
      );
    }
    const marketAddress = parseAddress(marketAddressStr, "chipshop.market.address");

    const paymentHeader = c.req.header("X-PAYMENT");

    const [allowed, price] = await publicClient.readContract({
      address: marketAddress,
      abi: chipShopMarketAbi,
      functionName: "quote",
      args: [BigInt(productId), userInputs],
    });
    if (!allowed) throw new BadRequestError("this license is not allowed for this product's policy");

    if (!paymentHeader) {
      const resource = `${baseUrlFromEnv()}/x402/products/${productId}?use=${query.use}&seats=${query.seats}&key=${query.key}`;
      return c.json(
        {
          x402Version: 1,
          accepts: [
            {
              scheme: "exact",
              network: "eip155:196",
              asset: deployments.usdt0,
              payTo: marketAddress,
              maxAmountRequired: price.toString(),
              resource,
              description: "ChipShop license purchase",
              mimeType: "application/octet-stream",
              extra: {
                productId,
                userInputs,
                buyerKey: query.key,
                nonceRule: "keccak256(abi.encode(market,productId,userInputs,buyerKey,salt))",
                eip3009: "ReceiveWithAuthorization",
              },
            },
          ],
        },
        402,
      );
    }

    // Settle path: verify X-PAYMENT, submit buyWithAuthorization via the
    // relayer (same submitBuyWithAuthorization as /api/relay/buy, which
    // recomputes the nonce itself -- a forged authorization.nonce just
    // fails on chain, it's never trusted), wait for Delivered, then return
    // {receiptId, txHash, cipherUrl, sealedKey}.
    const payment = parseX402PaymentHeader(paymentHeader);
    if (payment.authorization.to.toLowerCase() !== marketAddress.toLowerCase()) {
      throw new BadRequestError("authorization.to must be the ChipShopMarket address");
    }
    if (BigInt(payment.authorization.value) !== price) {
      throw new BadRequestError(`authorization.value (${payment.authorization.value}) does not match the live quote (${price})`);
    }
    const { r, s, v } = hexToSignature(payment.signature);

    const { txHash } = await submitBuyWithAuthorization({
      market: marketAddress,
      productId: BigInt(productId),
      userInputs,
      buyerKey: query.key,
      from: payment.authorization.from,
      value: BigInt(payment.authorization.value),
      validAfter: BigInt(payment.authorization.validAfter),
      validBefore: BigInt(payment.authorization.validBefore),
      salt: payment.authorization.salt,
      v: Number(v),
      r,
      s,
    });

    const { receiptId, blockNumber } = await waitForReceiptId(txHash);
    const { sealedKey } = await waitForDelivery(marketAddress, receiptId, blockNumber);
    const deployBlock = BigInt(deployments.chipshop.market.deployBlock ?? 0);
    const listing = await getProductListing(marketAddress, BigInt(productId), deployBlock);

    const responseHeader = Buffer.from(JSON.stringify({ x402Version: 1, receiptId: receiptId.toString(), txHash })).toString("base64");
    c.header("X-PAYMENT-RESPONSE", responseHeader);
    return c.json({
      receiptId: receiptId.toString(),
      txHash,
      cipherUrl: `${baseUrlFromEnv()}/api/blob/${listing.cipherRef}`,
      sealedKey,
    });
  });

  return app;
}
