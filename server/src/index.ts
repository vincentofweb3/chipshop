import { Hono } from "hono";
import { cors } from "hono/cors";
import { BaseError as ViemBaseError } from "viem";
import { loadEnv } from "./lib/env.js";

loadEnv();

import { openDb } from "./db/index.js";
import { healthRoute } from "./routes/health.js";
import { sponsorRoute } from "./routes/sponsor.js";
import { uploadRoute } from "./routes/upload.js";
import { blobRoute } from "./routes/blob.js";
import { relayBuyRoute } from "./routes/relayBuy.js";
import { x402Route } from "./routes/x402.js";
import { wellKnownRoute } from "./routes/wellKnown.js";
import { mcpHttpRoute } from "../mcp/http.js";
import { startDeliveryWorker } from "./delivery/worker.js";
import { createLiveMarketClient } from "./delivery/liveMarketClient.js";
import { loadDeployments } from "./lib/deployments.js";

const db = openDb();

function baseUrl(): string {
  // `??` doesn't catch an empty string, and PUBLIC_BASE_URL is blank until a
  // real host is deployed -- treat blank the same as unset.
  const configured = process.env.PUBLIC_BASE_URL?.trim();
  return configured || `http://localhost:${process.env.PORT ?? "8787"}`;
}

// --- delivery worker bootstrap -------------------------------------------
// Only starts if both DELIVERY_X25519_SK and a deployed market are
// configured. Otherwise the server still runs (routes/health report the
// real "not configured" state) -- this is Phase 1 skeleton, not a crash.
let deliveryWorkerRunning = false;
const deliveryConfigured = Boolean(
  process.env.DELIVERY_X25519_SK && loadDeployments().chipshop.market.address,
);

if (deliveryConfigured) {
  try {
    const deployments = loadDeployments();
    const sk = process.env.DELIVERY_X25519_SK!;
    const skBytes = Uint8Array.from(Buffer.from(sk.startsWith("0x") ? sk.slice(2) : sk, "hex"));
    const stop = startDeliveryWorker({
      db,
      market: createLiveMarketClient(),
      deliveryServiceSecretKey: skBytes,
      startBlock: BigInt(deployments.chipshop.market.deployBlock ?? 0),
      log: (msg) => console.log(`[delivery] ${msg}`),
    });
    deliveryWorkerRunning = true;
    process.on("SIGTERM", stop);
    process.on("SIGINT", stop);
  } catch (err) {
    console.warn(`[delivery] failed to start: ${err instanceof Error ? err.message : String(err)}`);
  }
} else {
  console.log(
    "[delivery] worker not started: needs DELIVERY_X25519_SK and a deployed ChipShopMarket address " +
      "(deployments/xlayer.json chipshop.market.address is pending deploy)",
  );
}

const app = new Hono();

// The frontend (Vercel/Cloudflare, or DeWEB) is served from a different
// origin than this API, and the buy flow runs entirely from the browser
// (sign -> relay -> poll -> decrypt), so every route here must be
// fetchable cross-origin. Nothing here is cookie/session-authenticated --
// requests are authorized by on-chain signatures, not origin -- so a
// permissive origin is safe.
app.use("*", cors({ origin: "*", allowMethods: ["GET", "POST", "OPTIONS"] }));

app.route("/", healthRoute(db, { running: deliveryWorkerRunning, configured: deliveryConfigured }));
app.route("/", sponsorRoute(db));
app.route("/", uploadRoute());
app.route("/", blobRoute());
app.route("/", relayBuyRoute());
app.route("/", x402Route(baseUrl));
app.route("/", wellKnownRoute(baseUrl));
app.route("/", mcpHttpRoute());

app.onError((err, c) => {
  const httpStatus = (err as { httpStatus?: number }).httpStatus;
  if (httpStatus) {
    return c.json({ error: err.name, message: err.message }, httpStatus as 400 | 429 | 501);
  }
  if (err instanceof ViemBaseError) {
    // simulateContract/writeContract throw this on a chain revert -- e.g. "ERC20:
    // transfer amount exceeds balance" when a buyer's authorization is for more than
    // their wallet holds. That's a real, actionable answer, not a server fault: surface
    // viem's own human-readable reason instead of a generic 500.
    console.error(err.shortMessage, err);
    return c.json({ error: "ChainReverted", message: err.shortMessage }, 400);
  }
  console.error(err);
  return c.json({ error: "InternalError", message: "unexpected server error" }, 500);
});

export default app;
