// ChipShopMarket ABI, hand-written from the function/event signatures in
// CLAUDE.md §4. Workstream A (contracts/) owns the actual Solidity and will
// produce a compiled ABI at contracts/out/ChipShopMarket.sol/ChipShopMarket.json
// once it's deployed -- swap this for that artifact's `abi` field then (the
// address comes from deployments/xlayer.json either way, so nothing else
// changes). Event indexing here is our best-effort guess (not specified
// exhaustively in the brief); re-derive from the real ABI once it exists.

import { parseAbi } from "viem";

export const chipShopMarketAbi = parseAbi([
  "function registerShop(uint256 shopId, string meta)",
  "function registerShopFor(uint256 shopId, address owner_, string meta, uint256 deadline, bytes sig)",
  "function listProduct(uint256 shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, string cipherRef, bytes sealedKeyForService, string meta) returns (uint256 productId)",
  "function setActive(uint256 productId, bool active)",
  "function quote(uint256 productId, uint8 userInputs) view returns (bool allowed, uint256 price, uint8 outputs)",
  "function buyWithAuthorization(uint256 productId, uint8 userInputs, bytes32 buyerKey, address from, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 salt, uint8 v, bytes32 r, bytes32 s)",
  "function buy(uint256 productId, uint8 userInputs, bytes32 buyerKey)",
  "function deliver(uint256 receiptId, bytes sealedKey)",
  "function refund(uint256 receiptId)",
  "function receipts(uint256 receiptId) view returns (uint256 productId, address buyer, uint8 inputs, uint8 outputs, uint96 paid, uint64 paidAt, uint8 status, bytes32 buyerKey)",
  "function products(uint256 productId) view returns (uint256 shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, bool active, uint32 sales)",
  "function shops(uint256 shopId) view returns (bool registered, uint8 policy)",
  "function stats() view returns (uint256 shopCount, uint256 productCount, uint256 receiptCount, uint256 volume)",
  "function nextProductId() view returns (uint256)",
  "function deliverer() view returns (address)",
  "function owner() view returns (address)",
  "event ShopRegistered(uint256 indexed shopId, address indexed owner, uint8 policy, string meta)",
  "event ProductListed(uint256 indexed productId, uint256 indexed shopId, uint96 basePrice, bytes32 plainSha256, bytes32 cipherSha256, string cipherRef, bytes sealedKeyForService, string meta)",
  "event Purchased(uint256 indexed receiptId, uint256 indexed productId, address indexed from, uint8 userInputs, uint8 outputs, uint256 price, bytes32 buyerKey)",
  "event Delivered(uint256 indexed receiptId, bytes sealedKey)",
]);

/** userInputs packing per CLAUDE.md §4 `quote`: U in bits 0-1, A in bit 2, S in bits 3-4. */
export function packUserInputs(use: 0 | 1 | 2 | 3, isAgent: boolean, seats: 0 | 1 | 2 | 3): number {
  return (use & 0b11) | ((isAgent ? 1 : 0) << 2) | ((seats & 0b11) << 3);
}
