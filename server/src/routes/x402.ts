// GET /x402/products/:id (CLAUDE.md §6) -- x402 payment-required flow.
//
// Real: the 402 response shape and its `accepts[0].extra` block, which
// don't depend on a live contract. Stubbed: `maxAmountRequired` needs a
// live `quote()` call against ChipShopMarket (not deployed), and the
// settle path (`X-PAYMENT` header present) needs the same plus
// buyWithAuthorization submission, so both branches throw a clear
// NotImplementedError once they reach the market address check.

import { Hono } from "hono";
import { getAddress, isHex, type Hex } from "viem";
import { loadDeployments } from "../lib/deployments.js";
import { BadRequestError, NotImplementedError } from "../lib/errors.js";
import { chipShopMarketAbi } from "../abi/market.js";
import { publicClient, parseAddress } from "../lib/chain.js";

export interface X402Query {
  use: number; // 0-3
  seats: number; // 0-3
  key: Hex; // buyerKey, bytes32
}

function parseX402Query(use: string | undefined, seats: string | undefined, key: string | undefined): X402Query {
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
    // relayer (same code as /api/relay/buy), wait for Delivered, then
    // return {receiptId, txHash, cipherUrl, sealedKey}. Not implemented
    // yet -- shares the same blocker (no deployed market to settle against
    // in a way we've live-tested) plus needs the delivery worker to have
    // actually run end-to-end at least once.
    throw new NotImplementedError("x402 settle path not implemented in this skeleton yet");
  });

  return app;
}
