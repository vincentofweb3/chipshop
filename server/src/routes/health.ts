// GET /api/health -- real status (CLAUDE.md §6): DB reachable, last
// processed block, and whether the market/delivery-worker are configured.

import { Hono } from "hono";
import type { DB } from "../db/index.js";
import { getLastProcessedBlock, healthCheck } from "../db/index.js";
import { loadDeployments } from "../lib/deployments.js";

export interface DeliveryWorkerStatus {
  running: boolean;
  configured: boolean;
}

export function healthRoute(db: DB, deliveryWorker: DeliveryWorkerStatus) {
  const app = new Hono();

  app.get("/api/health", (c) => {
    const dbOk = healthCheck(db);
    const lastBlock = getLastProcessedBlock(db);
    const deployments = loadDeployments();

    const marketConfigured = deployments.chipshop.market.address !== null;
    const ok = dbOk; // the server itself is healthy even while pending-deploy pieces are null

    return c.json(
      {
        ok,
        db: dbOk ? "reachable" : "unreachable",
        lastProcessedBlock: lastBlock !== undefined ? lastBlock.toString() : null,
        market: deployments.chipshop.market.address ?? "pending deploy",
        marketConfigured,
        deliveryWorker,
        chainId: deployments.chainId,
        time: new Date().toISOString(),
      },
      ok ? 200 : 503,
    );
  });

  return app;
}
