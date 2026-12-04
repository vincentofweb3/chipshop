// SiteRegistry (DeWEB) ABI fragment used by the upload fallback path.
// Selectors per CLAUDE.md §1: putFile 0xfab2ed82, appendChunk 0xe2b51347.

export const siteRegistryAbi = [
  {
    type: "function",
    name: "putFile",
    inputs: [
      { name: "container", type: "address" },
      { name: "path", type: "string" },
      { name: "contentType", type: "string" },
      { name: "sha256Hash", type: "bytes32" },
      { name: "data", type: "bytes" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "appendChunk",
    inputs: [
      { name: "container", type: "address" },
      { name: "path", type: "string" },
      { name: "expectIndex", type: "uint256" },
      { name: "data", type: "bytes" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
] as const;
