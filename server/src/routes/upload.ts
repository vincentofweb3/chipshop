// POST /api/upload (CLAUDE.md §6).
//
// Real, unit-tested today: request validation (size cap, cipherSha256
// match), and the SiteRegistry chunking math for the DeWEB fallback path
// (putFile first chunk <=24000B, then appendChunk for the rest).
//
// Stubbed, with a clear thrown error: the actual network call to either
// backend, because neither is live yet -- TapeRelay needs a
// TAPERELAY_DEV_KEY (spike S3 not run) and the DeWEB fallback needs the HQ
// container, which is still null in deployments/xlayer.json (spike S4).

import { Hono } from "hono";
import { sha256Hex } from "@chipshop/crypto";
import { BadRequestError, NotImplementedError } from "../lib/errors.js";
import { loadDeployments } from "../lib/deployments.js";

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB, per CLAUDE.md §6 MVP cap
export const SITE_REGISTRY_CHUNK_BYTES = 24000; // putFile first chunk + appendChunk cap, CLAUDE.md §1

export interface SiteRegistryChunks {
  first: Uint8Array;
  rest: Uint8Array[];
}

/** Splits ciphertext into SiteRegistry's putFile-first-chunk + appendChunk-rest shape. */
export function chunkForSiteRegistry(
  data: Uint8Array,
  chunkSize: number = SITE_REGISTRY_CHUNK_BYTES,
): SiteRegistryChunks {
  if (chunkSize <= 0) throw new Error("chunkSize must be positive");
  const first = data.subarray(0, Math.min(chunkSize, data.length));
  const rest: Uint8Array[] = [];
  for (let offset = first.length; offset < data.length; offset += chunkSize) {
    rest.push(data.subarray(offset, Math.min(offset + chunkSize, data.length)));
  }
  return { first, rest };
}

export interface UploadRequest {
  ciphertext: Uint8Array;
  cipherSha256: string; // 0x-prefixed hex, must match sha256(ciphertext)
  seller: string;
}

export function validateUploadRequest(req: UploadRequest): void {
  if (req.ciphertext.length === 0) throw new BadRequestError("ciphertext is empty");
  if (req.ciphertext.length > MAX_UPLOAD_BYTES) {
    throw new BadRequestError(`ciphertext exceeds the ${MAX_UPLOAD_BYTES} byte MVP cap`);
  }
  const actual = sha256Hex(req.ciphertext);
  if (actual.toLowerCase() !== req.cipherSha256.toLowerCase()) {
    throw new BadRequestError(`cipherSha256 mismatch: expected ${actual}, got ${req.cipherSha256}`);
  }
}

export function uploadRoute() {
  const app = new Hono();

  app.post("/api/upload", async (c) => {
    const contentType = c.req.header("content-type") ?? "";
    if (!contentType.includes("application/octet-stream") && !contentType.includes("multipart/form-data")) {
      throw new BadRequestError("expected application/octet-stream or multipart/form-data");
    }
    const cipherSha256 = c.req.header("x-cipher-sha256");
    const seller = c.req.header("x-seller-address");
    if (!cipherSha256 || !seller) {
      throw new BadRequestError("missing X-Cipher-Sha256 / X-Seller-Address headers");
    }

    const buf = new Uint8Array(await c.req.arrayBuffer());
    validateUploadRequest({ ciphertext: buf, cipherSha256, seller });
    // TODO(Phase 1, once sellers sign uploads): verify a seller signature
    // over (cipherSha256, size) here, same pattern as sponsorTypedData.

    const deployments = loadDeployments();
    if (process.env.TAPERELAY_DEV_KEY) {
      throw new NotImplementedError(
        "TAPERELAY_DEV_KEY is set, but the @tapestore/client integration (spike S3) is not wired up in " +
          "this skeleton -- no network call to TapeRelay is implemented yet",
      );
    }
    if (!deployments.chipshop.hq.container) {
      throw new NotImplementedError(
        "pending Spike S4 / Phase 1: DeWEB fallback storage needs chipshop.hq.container, which is still " +
          "null in deployments/xlayer.json -- HQ container has not been opened on mainnet yet",
      );
    }
    // From here: chunkForSiteRegistry(buf), then putFile(container,
    // `files/${cipherSha256}.bin`, "application/octet-stream", cipherSha256,
    // first) followed by appendChunk(...) for each rest[] chunk, via the
    // deployer/relayer wallet. Left unimplemented pending the above.
    throw new NotImplementedError("no storage backend is configured yet");
  });

  return app;
}
