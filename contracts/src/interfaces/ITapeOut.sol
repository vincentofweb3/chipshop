// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal TapeOut "processor" (the circuits ERC-721) surface ChipShopMarket and its
/// tests need. CLAUDE.md §1: selectors confirmed live on X Layer mainnet.
interface ICircuits {
    /// @dev `TAPEOUT_FEE()` must be paid exactly as native value. Used only by tests/scripts
    /// that tape out fixtures; ChipShopMarket itself never tapes anything out.
    function tapeout(bytes calldata netlist, uint32 nIn, uint32 nOut) external payable returns (uint256 id);

    /// @dev Combinational circuits only. Selector 0x934d06ea.
    function eval(uint256 id, bytes calldata inputs) external view returns (bytes memory);

    /// @dev Selector 0x084d60f1.
    function circuitInfo(uint256 id)
        external
        view
        returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount);

    /// @dev Selector 0x3fc4be56.
    function netlist(uint256 id) external view returns (bytes memory);

    function ownerOf(uint256 id) external view returns (address);

    function TAPEOUT_FEE() external view returns (uint256);
}

/// @notice Minimal TapeOut "transistors" (ERC-1155 NAND/LATCH) surface, used only by tests
/// and scripts to mint gates before taping out a fixture circuit.
interface ITransistors {
    function NAND() external view returns (uint256);
    function LATCH() external view returns (uint256);
    function mint(uint256 id, uint256 amount) external payable;
    function protocolFee() external view returns (uint256);
    function mintPrice() external view returns (uint256);
}
