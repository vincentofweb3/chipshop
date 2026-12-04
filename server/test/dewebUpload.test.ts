import { describe, expect, it } from "vitest";
import { sha256Hex } from "@chipshop/crypto";
import { cipherRefPath, uploadCiphertextToDeweb, type DewebStorageClient } from "../src/lib/dewebUpload.js";

function fakeClient() {
  const calls: { fn: string; args: unknown[] }[] = [];
  const client: DewebStorageClient = {
    async putFile(container, path, contentType, sha256Hash, data) {
      calls.push({ fn: "putFile", args: [container, path, contentType, sha256Hash, data.length] });
      return `0xput`;
    },
    async appendChunk(container, path, expectIndex, data) {
      calls.push({ fn: "appendChunk", args: [container, path, expectIndex, data.length] });
      return `0xappend${expectIndex}`;
    },
  };
  return { client, calls };
}

describe("uploadCiphertextToDeweb", () => {
  const CONTAINER = "0x4b7389abE3C5119614901eBF321bEB7F53C20663";

  it("uploads a single-chunk file via putFile only", async () => {
    const data = new Uint8Array(100).fill(7);
    const hash = sha256Hex(data) as `0x${string}`;
    const { client, calls } = fakeClient();

    const result = await uploadCiphertextToDeweb(data, hash, CONTAINER, client);

    expect(calls).toHaveLength(1);
    expect(calls[0]!.fn).toBe("putFile");
    expect(result.cipherRef).toBe(`deweb:${CONTAINER}/${cipherRefPath(hash)}`);
    expect(result.path).toBe(`files/${hash.slice(2)}.bin`);
    expect(result.txHashes).toEqual(["0xput"]);
  });

  it("splits a multi-chunk file into putFile + appendChunk calls, in order, with 1-based expectIndex", async () => {
    const chunkSize = 24000;
    const data = new Uint8Array(chunkSize * 2 + 500).fill(3);
    const hash = sha256Hex(data) as `0x${string}`;
    const { client, calls } = fakeClient();

    const result = await uploadCiphertextToDeweb(data, hash, CONTAINER, client, chunkSize);

    expect(calls).toHaveLength(3);
    expect(calls[0]!.fn).toBe("putFile");
    expect(calls[1]).toEqual({ fn: "appendChunk", args: [CONTAINER, result.path, 1, chunkSize] });
    expect(calls[2]).toEqual({ fn: "appendChunk", args: [CONTAINER, result.path, 2, 500] });
    expect(result.txHashes).toEqual(["0xput", "0xappend1", "0xappend2"]);
  });

  it("uses the lowercased hash (no 0x) as the file path", async () => {
    const data = new Uint8Array([1, 2, 3]);
    const hash = sha256Hex(data) as `0x${string}`;
    const { client } = fakeClient();

    const result = await uploadCiphertextToDeweb(data, hash, CONTAINER, client);

    expect(result.path).toBe(`files/${hash.slice(2)}.bin`);
    expect(result.path).not.toContain("0x");
  });
});
