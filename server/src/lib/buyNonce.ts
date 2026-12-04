// The purchase-binding nonce from CLAUDE.md §4:
//   nonce == keccak256(abi.encode(address(this), productId, userInputs, buyerKey, salt))
// Computed independently by the relayer (never trusting a client-supplied
// nonce) so a front-running attempt with a swapped productId/userInputs
// cannot produce a nonce the contract will accept.

import { encodeAbiParameters, keccak256, parseAbiParameters, type Address, type Hex } from "viem";

const BUY_NONCE_PARAMS = parseAbiParameters("address, uint256, uint8, bytes32, bytes32");

export function computeBuyNonce(
  market: Address,
  productId: bigint,
  userInputs: number,
  buyerKey: Hex,
  salt: Hex,
): Hex {
  const encoded = encodeAbiParameters(BUY_NONCE_PARAMS, [market, productId, userInputs, buyerKey, salt]);
  return keccak256(encoded);
}
