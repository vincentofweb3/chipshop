// Real viem-backed DewebStorageClient (server/src/lib/dewebUpload.ts), paid
// for by the deployer wallet (MAINNET_PLAYBOOK.md §1's DeWEB-fallback
// contingency budget). Each call waits for its own receipt before
// returning, so chunks land on chain in order and a failure is caught
// immediately rather than silently racing -- same approach as
// scripts/lib/deweb.mjs's sendAndWait.

import { waitForTransactionReceipt } from "viem/actions";
import { siteRegistryAbi } from "../abi/siteRegistry.js";
import { getDeployerWalletClient, publicClient } from "./chain.js";
import { loadDeployments } from "./deployments.js";
import type { DewebStorageClient } from "./dewebUpload.js";

function toHex(data: Uint8Array): `0x${string}` {
  return `0x${Array.from(data)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")}` as `0x${string}`;
}

async function sendAndWait(
  to: `0x${string}`,
  abi: typeof siteRegistryAbi,
  functionName: "putFile" | "appendChunk",
  args: readonly unknown[],
): Promise<string> {
  const wallet = getDeployerWalletClient();
  const hash = await wallet.writeContract({
    address: to,
    abi,
    functionName,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    args: args as any,
  });
  const receipt = await waitForTransactionReceipt(publicClient, { hash });
  if (receipt.status !== "success") {
    throw new Error(`${functionName} reverted: ${hash}`);
  }
  return hash;
}

export function createLiveDewebStorageClient(): DewebStorageClient {
  const registry = loadDeployments().tapeout.siteRegistry as `0x${string}`;
  return {
    async putFile(container, path, contentType, sha256Hash, data) {
      return sendAndWait(registry, siteRegistryAbi, "putFile", [
        container,
        path,
        contentType,
        sha256Hash,
        toHex(data),
      ]);
    },
    async appendChunk(container, path, expectIndex, data) {
      return sendAndWait(registry, siteRegistryAbi, "appendChunk", [
        container,
        path,
        BigInt(expectIndex),
        toHex(data),
      ]);
    },
  };
}
