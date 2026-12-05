// TapeOut processor ("circuits") ABI, from CLAUDE.md §1's TAP-02 ABI table,
// plus the standard ERC-721 transferFrom used to hand a freshly minted shop
// circuit to its real owner.

import { parseAbi } from "viem";

export const processorAbi = parseAbi([
  "function tapeout(bytes netlist, uint32 nIn, uint32 nOut) payable returns (uint256 id)",
  "function TAPEOUT_FEE() view returns (uint256)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function transferFrom(address from, address to, uint256 tokenId)",
  "event TapedOut(uint256 indexed id, address indexed author, uint32 gateCount, uint32 nState)",
]);
