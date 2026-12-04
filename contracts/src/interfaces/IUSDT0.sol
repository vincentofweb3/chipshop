// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @notice USD₮0 on X Layer: a standard FiatToken-style ERC20 plus EIP-3009
/// (`ReceiveWithAuthorization`/`TransferWithAuthorization`). Confirmed live against
/// `0x779Ded0c9e1022225f8E0630b35a9b54bE713736` in Spike S0 (docs/ADDRESSES.md) — typehashes
/// match the standard EIP-3009 typehashes exactly. No EIP-2612 `permit()` (no typehash, reverts).
interface IUSDT0 is IERC20 {
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;

    function authorizationState(address authorizer, bytes32 nonce) external view returns (bool);

    function DOMAIN_SEPARATOR() external view returns (bytes32);
}
