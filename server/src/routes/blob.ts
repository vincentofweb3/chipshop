// GET /api/blob/:ref (CLAUDE.md §6) -- a streaming read proxy, used only if
// direct browser reads from TapeRelay fail on CORS.
//
// Real, unit-tested today: cipherRef parsing (`taperelay:<account>/<object>`
// or `deweb:<container>/<path>`).
//
// Stubbed: the actual fetch+stream, because no TapeRelay account or DeWEB
// gateway base URL is configured yet (same blockers as upload.ts).

import { Hono } from "hono";
import { BadRequestError, NotImplementedError } from "../lib/errors.js";

export type CipherRef =
  | { scheme: "taperelay"; account: string; object: string }
  | { scheme: "deweb"; container: string; path: string };

/** Parses a `cipherRef` as produced by ProductListed's `cipherRef` field. */
export function parseCipherRef(ref: string): CipherRef {
  const taperelay = /^taperelay:([^/]+)\/(.+)$/.exec(ref);
  if (taperelay) {
    return { scheme: "taperelay", account: taperelay[1]!, object: taperelay[2]! };
  }
  const deweb = /^deweb:([^/]+)\/(.+)$/.exec(ref);
  if (deweb) {
    return { scheme: "deweb", container: deweb[1]!, path: deweb[2]! };
  }
  throw new BadRequestError(`unrecognized cipherRef scheme: ${ref}`);
}

export function blobRoute() {
  const app = new Hono();

  app.get("/api/blob/*", (c) => {
    // Use a wildcard + manual slice rather than a `:ref{.+}` param, so the
    // route works regardless of this Hono version's regex-param support --
    // cipherRef itself contains slashes (`taperelay:<account>/<object>`).
    const ref = c.req.path.replace(/^\/api\/blob\//, "");
    const parsed = parseCipherRef(ref);

    if (parsed.scheme === "taperelay") {
      if (!process.env.TAPERELAY_GATEWAY_BASE) {
        throw new NotImplementedError(
          "TAPERELAY_GATEWAY_BASE is not configured -- pending Spike S3 (no TapeRelay account provisioned yet)",
        );
      }
    } else {
      if (!process.env.DEWEB_GATEWAY_BASE) {
        throw new NotImplementedError(
          "DEWEB_GATEWAY_BASE is not configured -- pending Spike S4 / HQ container deploy",
        );
      }
    }
    // From here: fetch the resolved URL, stream the body back, and let the
    // client verify cipherSha256 itself (CLAUDE.md §6: "the client still
    // checks cipherSha256"). Left unimplemented pending the above.
    throw new NotImplementedError("no gateway base URL configured for this cipherRef scheme yet");
  });

  return app;
}
