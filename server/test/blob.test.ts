import { describe, expect, it } from "vitest";
import { parseCipherRef } from "../src/routes/blob.js";

describe("parseCipherRef", () => {
  it("parses a taperelay ref", () => {
    const r = parseCipherRef("taperelay:acct123/obj456");
    expect(r).toEqual({ scheme: "taperelay", account: "acct123", object: "obj456" });
  });

  it("parses a deweb ref with a nested path", () => {
    const r = parseCipherRef("deweb:0xContainer/files/abc.bin");
    expect(r).toEqual({ scheme: "deweb", container: "0xContainer", path: "files/abc.bin" });
  });

  it("rejects an unrecognized scheme", () => {
    expect(() => parseCipherRef("ftp://example.com/x")).toThrow();
    expect(() => parseCipherRef("not-a-ref")).toThrow();
  });
});
