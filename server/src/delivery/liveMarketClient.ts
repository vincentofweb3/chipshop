// Real viem-backed MarketClient, built to the ChipShopMarket ABI in
// server/src/abi/market.ts. NOT live-tested: there is no deployed
// ChipShopMarket yet (deployments/xlayer.json -> chipshop.market.address is
// null as of Phase 1 kickoff). `createLiveMarketClient()` throws clearly if
// called before that address is configured; once workstream A deploys and
// records the address + deployBlock, this should work unmodified against
// the real contract -- the delivery worker's unit tests already exercise
// the exact same code path (unseal -> reseal -> deliver) via a fake client.

import { getContractEvents } from "viem/actions";
import { chipShopMarketAbi } from "../abi/market.js";
import { getDeliveryWalletClient, parseAddress, publicClient } from "../lib/chain.js";
import { loadDeployments } from "../lib/deployments.js";
import type { MarketClient, PurchasedEvent } from "./types.js";

// CLAUDE.md §6 says to page in 10k-block windows, but rpc.xlayer.tech itself
// enforces a hard 100-block max per eth_getLogs call (confirmed empirically --
// anything larger errors with "block range greater than 100 max"), so that's
// the real constraint to page by here.
const LOG_WINDOW = 100n;

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToHex(b: Uint8Array): `0x${string}` {
  return `0x${Array.from(b)
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("")}` as `0x${string}`;
}

export function createLiveMarketClient(): MarketClient {
  const deployments = loadDeployments();
  const marketAddress = parseAddress(deployments.chipshop.market.address, "chipshop.market.address");

  return {
    async getPurchasedSince(fromBlock) {
      const latestBlock = await publicClient.getBlockNumber();
      const events: PurchasedEvent[] = [];
      for (let start = fromBlock; start <= latestBlock; start += LOG_WINDOW) {
        const end = start + LOG_WINDOW - 1n > latestBlock ? latestBlock : start + LOG_WINDOW - 1n;
        const logs = await getContractEvents(publicClient, {
          address: marketAddress,
          abi: chipShopMarketAbi,
          eventName: "Purchased",
          fromBlock: start,
          toBlock: end,
        });
        for (const l of logs) {
          const a = l.args;
          if (
            a.receiptId === undefined ||
            a.productId === undefined ||
            a.from === undefined ||
            a.userInputs === undefined ||
            a.outputs === undefined ||
            a.price === undefined ||
            a.buyerKey === undefined
          ) {
            continue; // malformed/partial log -- skip rather than crash the poll loop
          }
          events.push({
            receiptId: a.receiptId.toString(),
            productId: a.productId.toString(),
            buyer: a.from,
            userInputs: a.userInputs,
            outputs: a.outputs,
            price: a.price.toString(),
            buyerKey: hexToBytes(a.buyerKey),
            blockNumber: l.blockNumber,
            txHash: l.transactionHash,
          });
        }
      }
      return { events, latestBlock };
    },

    async getSealedKeyForService(productId) {
      // "The sealed key lives only in the event" (CLAUDE.md §4) -- so we
      // have to find the ProductListed log, not read it from storage.
      const deployBlock = BigInt(deployments.chipshop.market.deployBlock ?? 0);
      const latestBlock = await publicClient.getBlockNumber();
      for (let start = deployBlock; start <= latestBlock; start += LOG_WINDOW) {
        const end = start + LOG_WINDOW - 1n > latestBlock ? latestBlock : start + LOG_WINDOW - 1n;
        const logs = await getContractEvents(publicClient, {
          address: marketAddress,
          abi: chipShopMarketAbi,
          eventName: "ProductListed",
          fromBlock: start,
          toBlock: end,
          args: { productId: BigInt(productId) },
        });
        if (logs.length > 0) {
          const sealed = logs[logs.length - 1]!.args.sealedKeyForService;
          if (!sealed) throw new Error(`ProductListed log for ${productId} missing sealedKeyForService`);
          return hexToBytes(sealed);
        }
      }
      throw new Error(`no ProductListed log found for productId ${productId}`);
    },

    async deliver(receiptId, sealedKey) {
      const wallet = getDeliveryWalletClient();
      return wallet.writeContract({
        address: marketAddress,
        abi: chipShopMarketAbi,
        functionName: "deliver",
        args: [BigInt(receiptId), bytesToHex(sealedKey)],
      });
    },
  };
}
