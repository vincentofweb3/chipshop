// Reads deployments/xlayer.json as the single source of truth for on-chain values
// (CLAUDE.md §0.9) and builds the TARGET object scripts/lib/deweb.mjs needs. Nothing here
// is hardcoded per-deploy — a redeploy to a different processor only changes that file.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getAddress } from "viem";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DEPLOYMENTS_PATH = path.join(REPO_ROOT, "deployments", "xlayer.json");

export function loadDeployments() {
  const raw = fs.readFileSync(DEPLOYMENTS_PATH, "utf8");
  return JSON.parse(raw);
}

/**
 * Builds the TARGET config for scripts/lib/deweb.mjs from deployments/xlayer.json.
 * Throws with a clear message if the HQ circuit hasn't been taped out yet — there is
 * nothing to publish to until `chipshop.hq.id` and `chipshop.hq.dewebName`'s processor
 * number are known.
 */
export function buildTarget(deployments = loadDeployments()) {
  const { tapeout, chipshop } = deployments;
  const proc = chipshop.processor;
  const hq = chipshop.hq;
  if (proc.circuits == null || proc.number == null) {
    throw new Error("deployments/xlayer.json: chipshop.processor is not set yet (pending deploy) — nothing to tape the HQ circuit onto");
  }
  if (hq.id == null) {
    throw new Error("deployments/xlayer.json: chipshop.hq.id is not set yet (pending deploy) — tape out the HQ circuit first, then fill this in");
  }
  return Object.freeze({
    chainId: deployments.chainId,
    areaCode: 2,
    processorNumber: proc.number,
    circuits: getAddress(proc.circuits),
    circuitId: BigInt(hq.id),
    factory: getAddress(tapeout.factory),
    opener: getAddress(tapeout.opener),
    registry: getAddress(tapeout.siteRegistry),
    binding: getAddress(tapeout.domainBinding),
    // Protocol-wide beacon implementations behind the SiteRegistry/DomainBinding proxies
    // (docs/research/tapeout_tech_brief.md §2) — the same for every DeWEB site, not ours.
    // A publish warns, rather than refuses, if these differ: the owner can upgrade them.
    registryImpl: getAddress("0xa85c4143d1D4A77f54b8e4ecC9E6D1418Afea45f"),
    bindingImpl: getAddress("0x5eBF29b80789e548907C707530C3C7607C4347Df"),
    gatewayDomain: "tapekit.org",
    l1Oracle: "0x420000000000000000000000000000000000000F",
    publicRpc: process.env.RPC_URL || "https://rpc.xlayer.tech",
  });
}

export { DEPLOYMENTS_PATH, REPO_ROOT };
