// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {KredReactive} from "../src/KredReactive.sol";

contract LinkKred is Script {
    uint256 internal constant LASNA = 5318007;
    string internal constant PATH = "deployments/testnet.json";

    function run() external {
        require(block.chainid == LASNA, "wrong chain");
        string memory json = vm.readFile(PATH);

        KredReactive reactive = KredReactive(payable(vm.parseJsonAddress(json, ".reactive")));
        address kred = vm.parseJsonAddress(json, ".kred");

        require(address(reactive).code.length > 0, "no KredReactive at address");

        address current = reactive.kred();
        if (current == kred) {
            console2.log("Already linked to", kred);
            return;
        }

        if (current != address(0)) {
            console2.log("KredReactive is linked to", current);
            console2.log("testnet.json kred is", kred);
            revert("KredReactive already linked to a different Kred; re-run steps 2-4 with FORCE=true");
        }

        vm.startBroadcast();

        (, address sender,) = vm.readCallers();
        require(sender == reactive.deployer(), "broadcaster is not KredReactive's deployer");
        reactive.setKred(kred);

        vm.stopBroadcast();

        require(reactive.kred() == kred, "failed to set kred address in reactive contract");
        console2.log("Linked KredReactive", address(reactive));
        console2.log("to Kred", kred);
    }
}
