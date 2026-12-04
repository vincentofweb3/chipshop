// DeWEB SiteRegistry fallback storage (CLAUDE.md §6 upload fallback, §1
// selectors). Spike S3 decided this is the storage path -- TapeRelay's own
// AI-facing runbook says generating a developer key is a human console
// step, not something to automate (see docs/ADDRESSES.md "Spike S3").
//
// Depends only on `DewebStorageClient`, not viem directly, so the chunking
// and sequencing logic is unit-testable against an in-memory fake -- same
// pattern as delivery/types.ts's MarketClient.

import { chunkForSiteRegistry, SITE_REGISTRY_CHUNK_BYTES } from "../routes/upload.js";

export interface DewebStorageClient {
  /** `putFile(container, path, contentType, sha256Hash, data)`; returns the tx hash. */
  putFile(
    container: string,
    path: string,
    contentType: string,
    sha256Hash: `0x${string}`,
    data: Uint8Array,
  ): Promise<string>;
  /** `appendChunk(container, path, expectIndex, data)`; returns the tx hash. */
  appendChunk(container: string, path: string, expectIndex: number, data: Uint8Array): Promise<string>;
}

export function cipherRefPath(cipherSha256: `0x${string}`): string {
  return `files/${cipherSha256.slice(2)}.bin`;
}

/**
 * Uploads ciphertext to the HQ container via SiteRegistry, chunk by chunk
 * (first chunk via putFile, the rest via appendChunk, in order -- expectIndex
 * starts at 1 since putFile's data counts as chunk 0). Returns the
 * `cipherRef` CLAUDE.md §6 expects: `deweb:<container>/files/<hash>.bin`.
 */
export async function uploadCiphertextToDeweb(
  ciphertext: Uint8Array,
  cipherSha256: `0x${string}`,
  container: string,
  client: DewebStorageClient,
  chunkSize: number = SITE_REGISTRY_CHUNK_BYTES,
): Promise<{ cipherRef: string; path: string; txHashes: string[] }> {
  const path = cipherRefPath(cipherSha256);
  const { first, rest } = chunkForSiteRegistry(ciphertext, chunkSize);
  const txHashes: string[] = [];
  txHashes.push(await client.putFile(container, path, "application/octet-stream", cipherSha256, first));
  for (let i = 0; i < rest.length; i++) {
    txHashes.push(await client.appendChunk(container, path, i + 1, rest[i]));
  }
  return { cipherRef: `deweb:${container}/${path}`, path, txHashes };
}
