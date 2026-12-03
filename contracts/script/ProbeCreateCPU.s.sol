// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "forge-std/interfaces/IERC20.sol";
import {StdCheats} from "forge-std/StdCheats.sol";

interface IFactory {
    function createCPU(string memory name, string memory symbol, string memory story, uint256 supply, uint256 mintPrice)
        external
        payable
        returns (address transistors, address circuits);
    function deployFee() external view returns (uint256);
}

/// @notice Spike-only probe (not a deliverable): tests whether createCPU's fee is paid via
/// USD₮0 approve+transferFrom instead of native OKB value, by using forge-std's `deal` cheat
/// to give a fresh address USD₮0 balance and allowance, then calling createCPU with a brand
/// new name on a local simulation only (no --broadcast, nothing touches real mainnet).
contract ProbeCreateCPU is Script, StdCheats {
    address constant FACTORY = 0x1f09DAeFA827f02CBb40967cc91b259763760761;
    address constant USDT0 = 0x779Ded0c9e1022225f8E0630b35a9b54bE713736;

    function run() external {
        IFactory factory = IFactory(FACTORY);
        uint256 fee = factory.deployFee();
        console2.log("deployFee():", fee);

        address prober = address(0xBEEF00000000000000000000000000000000EF);
        deal(USDT0, prober, fee * 10);
        vm.deal(prober, 1 ether);

        console2.log("--- attempt WITHOUT usd0 approval, native value = fee ---");
        vm.startPrank(prober);
        try factory.createCPU{value: fee}("ProbeNoApprove1", "PRB1", "probe", 10000, 0) returns (
            address t, address c
        ) {
            console2.log("unexpected success", t, c);
        } catch (bytes memory reason) {
            console2.log("reverted as expected, len:", reason.length);
        }
        vm.stopPrank();

        console2.log("--- attempt WITH usd0 approval for `fee`, native value = 0 ---");
        vm.startPrank(prober);
        bool ok = IERC20(USDT0).approve(FACTORY, fee);
        console2.log("approve() returned:", ok);
        console2.log("allowance now:", IERC20(USDT0).allowance(prober, FACTORY));
        console2.log("usd0 balance now:", IERC20(USDT0).balanceOf(prober));
        try factory.createCPU{value: 0}("ProbeWithApprove1", "PRB2", "probe", 10000, 0) returns (
            address t, address c
        ) {
            console2.log("SUCCESS with USD0 approval:", t, c);
        } catch (bytes memory reason) {
            console2.log("still reverted, len:", reason.length);
            console2.logBytes(reason);
        }
        vm.stopPrank();
    }
}
