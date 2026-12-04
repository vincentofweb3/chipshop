// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {ChipShopMarket} from "../src/ChipShopMarket.sol";

/// @notice Deploys ChipShopMarket reading every address/id from deployments/xlayer.json —
/// CLAUDE.md §0.9/§4: the processor and template id are constructor arguments, never
/// hardcoded in the contract or in this script.
///
/// NOT meant to run for real yet: `chipshop.templateT1.id` and `chipshop.treasury` are still
/// null in deployments/xlayer.json pending the real mainnet tape-out (our own `createCPU` is
/// blocked on a BEM fee — see docs/ADDRESSES.md "Root cause found" — and the final processor
/// decision is due 2026-12-04 10:00 UTC). This script fails loudly with a clear message rather
/// than deploying against a placeholder.
contract DeployMarket is Script {
    string constant DEPLOYMENTS_PATH = "../deployments/xlayer.json";

    function run() external {
        string memory json = vm.readFile(DEPLOYMENTS_PATH);

        address usdt0 = _readAddress(json, ".usdt0", "usdt0");
        address processor = _readAddress(json, ".chipshop.processor.circuits", "chipshop.processor.circuits");
        uint256 templateId = _readTemplateId(json);
        address treasury = _readAddress(json, ".chipshop.treasury", "chipshop.treasury");
        address relayer = _readAddress(json, ".wallets.relayer.address", "wallets.relayer.address");
        address deliverer = _readAddress(json, ".wallets.delivery.address", "wallets.delivery.address");

        uint256 deployerPk = vm.envUint("DEPLOYER_PK");
        address deployer = vm.addr(deployerPk);

        console2.log("processor:   ", processor);
        console2.log("templateId:  ", templateId);
        console2.log("usdt0:       ", usdt0);
        console2.log("treasury:    ", treasury);
        console2.log("relayer:     ", relayer);
        console2.log("deliverer:   ", deliverer);
        console2.log("owner (dplr):", deployer);

        vm.startBroadcast(deployerPk);
        ChipShopMarket market =
            new ChipShopMarket(processor, templateId, usdt0, treasury, relayer, deliverer, deployer);
        vm.stopBroadcast();

        console2.log("ChipShopMarket deployed at:", address(market));
    }

    function _readAddress(string memory json, string memory path, string memory label)
        internal
        returns (address)
    {
        try vm.parseJsonAddress(json, path) returns (address a) {
            require(
                a != address(0),
                string.concat(label, " is null/zero in deployments/xlayer.json -- fill it in before deploying")
            );
            return a;
        } catch {
            revert(
                string.concat(
                    label, " is missing or not an address in deployments/xlayer.json -- fill it in before deploying"
                )
            );
        }
    }

    function _readTemplateId(string memory json) internal returns (uint256) {
        string memory label = "chipshop.templateT1.id";
        string memory errMsg = string.concat(
            label,
            " is null in deployments/xlayer.json -- T1 has not been taped out on mainnet yet. ",
            "Run TapeOutTemplate.s.sol and fill this in before deploying ChipShopMarket."
        );
        try vm.parseJsonUint(json, ".chipshop.templateT1.id") returns (uint256 id) {
            require(id != 0, errMsg);
            return id;
        } catch {
            revert(errMsg);
        }
    }
}
